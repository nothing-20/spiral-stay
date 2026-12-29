import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config";
import { Student } from "../types/student";
import { Bed } from "../types/property";
import { propertyService } from "./propertyService";
import { eventBus } from "./eventBus";
import { cloudSyncService, stripUndefinedDeep } from "./cloudSyncService";
import { auditService } from "./auditService";
import { getPermissionsForRole } from "../constants/permissions";
import { UserRole } from "../types/user";

const STUDENTS_KEY = "hostelos_db_students";

const SEED_STUDENTS: Student[] = [
  {
    id: "STU-94821",
    name: "Ramesh Kumar",
    phone: "+91 99999 88888",
    email: "ramesh@gmail.com",
    dob: "2004-05-12",
    gender: "Male",
    parentName: "Suresh Kumar",
    parentPhone: "+91 98888 77777",
    parentRelation: "Father",
    emergencyContactName: "Vijay Kumar",
    emergencyContactPhone: "+91 97777 66666",
    
    // Accommodation - mapped to seeded Room 101 Bed A
    buildingId: "BLD-A",
    roomId: "RM-101",
    bedId: "BD-101-A",
    
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
    
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    aadhaarNumber: "1234 5678 9012",
    
    stage: "Active Resident",
    status: "Active",
    joinedAt: "2026-06-01T10:00:00Z",
    
    activities: [
      { id: "A-1", timestamp: "2026-06-01T10:00:00Z", action: "Admission completed", operator: "Warden Operator", notes: "Initial onboarding checkbook verified." },
      { id: "A-2", timestamp: "2026-06-01T10:15:00Z", action: "Bed allocation confirmed", operator: "Warden Operator", notes: "Assigned to Room 101 Bed A." }
    ],
    notes: [
      { id: "N-1", timestamp: "2026-06-01T11:00:00Z", operator: "Warden Operator", noteText: "Quiet resident, paid deposit via UPI." }
    ]
  },
  {
    id: "STU-74822",
    name: "Arun Singh",
    phone: "+91 99999 11111",
    email: "arun@gmail.com",
    dob: "2003-11-22",
    gender: "Male",
    parentName: "Madan Singh",
    parentPhone: "+91 91111 22222",
    parentRelation: "Father",
    
    // Accommodation - mapped to seeded Room 201 Bed A
    buildingId: "BLD-A",
    roomId: "RM-201",
    bedId: "BD-201-A",
    
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 1500, // Late fee dues
    
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: false,
    
    stage: "Pending Documents",
    status: "Active",
    joinedAt: "2026-07-01T14:30:00Z",
    
    activities: [
      { id: "A-3", timestamp: "2026-07-01T14:30:00Z", action: "Admission initiated", operator: "Warden Operator", notes: "Aadhaar verified. Agreement signature pending." }
    ],
    notes: []
  }
];

const initializeStudentsLocalStorage = () => {
  if (!localStorage.getItem(STUDENTS_KEY)) {
    localStorage.setItem(STUDENTS_KEY, JSON.stringify(SEED_STUDENTS));
  }
};

initializeStudentsLocalStorage();

export const studentService = {
  getStudents: (): Student[] => {
    const data = localStorage.getItem(STUDENTS_KEY);
    if (data) return JSON.parse(data);
    return cloudSyncService.isCloudEnabled() ? [] : SEED_STUDENTS;
  },

  getStudent: (id: string): Student | undefined => {
    return studentService.getStudents().find((s) => s.id === id);
  },

  saveStudents: (list: Student[]): void => {
    localStorage.setItem(STUDENTS_KEY, JSON.stringify(list));
  },

  addStudent: (s: Omit<Student, "id" | "joinedAt" | "activities" | "notes">): Student => {
    const list = studentService.getStudents();
    const toPhoneKey = (raw: string) => {
      const digits = (raw || "").replace(/\D/g, "");
      return digits.length >= 10 ? digits.slice(-10) : digits;
    };
    const cleanPhone = toPhoneKey(s.phone || "");
    const cleanEmail = (s.email || "").trim().toLowerCase();

    const duplicate = list.find((existing) => {
      if (existing.stage === "Archived" || existing.status === "Inactive") return false;
      const existingPhone = toPhoneKey(existing.phone || "");
      const existingEmail = (existing.email || "").trim().toLowerCase();
      return (
        (cleanPhone.length >= 7 && existingPhone === cleanPhone) ||
        (cleanEmail.length > 0 && existingEmail === cleanEmail)
      );
    });
    if (duplicate) {
      throw new Error(
        `An active resident (${duplicate.name}, ${duplicate.id}) already exists with this phone or email.`
      );
    }

    const beds = propertyService.getBeds();
    const targetBed = beds.find((b) => b.id === s.bedId);
    if (targetBed && targetBed.status !== "Available" && targetBed.status !== "Reserved") {
      throw new Error(`Bed ${targetBed.bedNumber} is currently ${targetBed.status} and cannot be allocated.`);
    }
    if (s.roomId) {
      propertyService.validateGenderCompatibility(s.roomId, s.gender);
    }

    const activeBedHolder = s.bedId
      ? list.find((existing) => existing.bedId === s.bedId && existing.status === "Active" && existing.stage !== "Archived")
      : undefined;
    if (activeBedHolder) {
      throw new Error(`Bed ${s.bedId} is already assigned to active resident ${activeBedHolder.name}.`);
    }

    const newStudent: Student = {
      ...s,
      id: `STU-${Math.floor(Math.random() * 90000) + 10000}`,
      joinedAt: new Date().toISOString(),
      activities: [
        { id: `ACT-${Date.now()}`, timestamp: new Date().toISOString(), action: "Student profile initialized", operator: "System Admin" }
      ],
      notes: [],
    };
    
    studentService.saveStudents([...list, newStudent]);
    void cloudSyncService.persistDoc(
      "students",
      newStudent.id,
      newStudent as unknown as Record<string, unknown>
    );
    auditService.recordAudit({
      action: "StudentAdmitted",
      module: "student",
      entityId: newStudent.id,
      summary: `Resident ${newStudent.name} initialized (Bed ${newStudent.bedId}).`,
    });

    // Force claim bed status in property system
    if (targetBed) {
      propertyService.updateBed({ ...targetBed, status: "Occupied", occupiedByStudentId: newStudent.id, reservedById: null });
      propertyService.recordOccupancyHistory({
        roomId: targetBed.roomId,
        bedId: targetBed.id,
        studentId: newStudent.id,
        studentName: newStudent.name,
        action: "Allocated",
        actor: "System Admin",
      });
    }

    return newStudent;
  },

  admitStudentAtomic: async (
    s: Omit<Student, "id" | "joinedAt" | "activities" | "notes">,
    operator = "System Admin",
    options?: { actorRole?: UserRole | string; authorizedPropertyIds?: Set<string> }
  ): Promise<Student> => {
    if (options?.actorRole) {
      const perms = getPermissionsForRole(options.actorRole);
      if (!perms.includes("write:operations")) {
        throw new Error("Permission denied: your role cannot admit residents or allocate beds.");
      }
    }
    const list = studentService.getStudents();
    const toPhoneKey = (raw: string) => {
      const digits = (raw || "").replace(/\D/g, "");
      return digits.length >= 10 ? digits.slice(-10) : digits;
    };
    const cleanPhone = toPhoneKey(s.phone || "");
    const cleanEmail = (s.email || "").trim().toLowerCase();

    const duplicate = list.find((existing) => {
      if (existing.stage === "Archived" || existing.status === "Inactive") return false;
      const existingPhone = toPhoneKey(existing.phone || "");
      const existingEmail = (existing.email || "").trim().toLowerCase();
      return (
        (cleanPhone.length >= 7 && existingPhone === cleanPhone) ||
        (cleanEmail.length > 0 && existingEmail === cleanEmail)
      );
    });
    if (duplicate) {
      throw new Error(
        `An active resident (${duplicate.name}, ${duplicate.id}) already exists with this phone or email.`
      );
    }

    const beds = propertyService.getBeds();
    const targetBed = beds.find((b) => b.id === s.bedId);
    if (targetBed && targetBed.status !== "Available" && targetBed.status !== "Reserved") {
      throw new Error(`Bed ${targetBed.bedNumber} is currently ${targetBed.status} and cannot be allocated.`);
    }
    if (s.roomId) {
      propertyService.validateGenderCompatibility(s.roomId, s.gender);
    }
    const roomObj = s.roomId ? propertyService.getRooms().find((r) => r.id === s.roomId) : undefined;
    const floorObj = roomObj ? propertyService.getFloors().find((f) => f.id === roomObj.floorId) : undefined;
    const buildingObj = floorObj ? propertyService.getBuildings().find((b) => b.id === floorObj.buildingId) : undefined;
    const resolvedPropId = s.propertyId || buildingObj?.hostelId;
    if (
      options?.authorizedPropertyIds &&
      options.authorizedPropertyIds.size > 0 &&
      resolvedPropId &&
      !options.authorizedPropertyIds.has(resolvedPropId)
    ) {
      throw new Error("Cannot allocate a bed outside your authorized hostel property scope.");
    }
    const activeBedHolder = s.bedId
      ? list.find((existing) => existing.bedId === s.bedId && existing.status === "Active" && existing.stage !== "Archived")
      : undefined;
    if (activeBedHolder) {
      throw new Error(`Bed ${s.bedId} is already assigned to active resident ${activeBedHolder.name}.`);
    }

    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId || !s.bedId) {
      return studentService.addStudent(s);
    }

    const newStudent: Student = {
      ...s,
      id: `STU-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900) + 100}`,
      joinedAt: new Date().toISOString(),
      activities: [
        { id: `ACT-${Date.now()}`, timestamp: new Date().toISOString(), action: "Student profile initialized", operator },
      ],
      notes: [],
    };

    const studentRef = doc(db, "hostels", hostelId, "students", newStudent.id);
    const bedRef = doc(db, "hostels", hostelId, "beds", s.bedId);

    const committedBed = await runTransaction(db, async (transaction) => {
      const [studentSnap, bedSnap] = await Promise.all([
        transaction.get(studentRef),
        transaction.get(bedRef),
      ]);

      if (studentSnap.exists()) {
        throw new Error("Generated student ID collision. Please retry admission.");
      }
      if (!bedSnap.exists()) {
        throw new Error("Selected bed does not exist in cloud property records.");
      }

      const bedData = bedSnap.data() as Bed;
      if (bedData.status !== "Available" && bedData.status !== "Reserved") {
        throw new Error(`Bed ${bedData.bedNumber} is currently ${bedData.status} and cannot be allocated.`);
      }
      if (bedData.occupiedByStudentId) {
        throw new Error(`Bed ${bedData.bedNumber} was just claimed by another resident.`);
      }

      transaction.set(
        studentRef,
        stripUndefinedDeep({
          ...newStudent,
          hostelId,
          cloudUpdatedAt: serverTimestamp(),
        })
      );
      transaction.update(bedRef, {
        status: "Occupied",
        occupiedByStudentId: newStudent.id,
        cloudUpdatedAt: serverTimestamp(),
      });

      return { ...bedData, status: "Occupied" as const, occupiedByStudentId: newStudent.id };
    });

    studentService.saveStudents([...studentService.getStudents(), newStudent]);
    propertyService.syncBedLocal(committedBed);
    auditService.recordAudit({
      action: "StudentAdmitted",
      module: "student",
      entityId: newStudent.id,
      summary: `Admitted ${newStudent.name} into Room ${newStudent.roomId}.`,
      actorName: operator,
    });

    return newStudent;
  },

  updateStudent: (student: Student, actorName?: string, options?: { skipAudit?: boolean }): void => {
    const list = studentService.getStudents();
    const prev = list.find((s) => s.id === student.id);
    const updated = list.map((s) => (s.id === student.id ? student : s));
    studentService.saveStudents(updated);
    void cloudSyncService.persistDoc(
      "students",
      student.id,
      student as unknown as Record<string, unknown>
    );
    if (prev && !options?.skipAudit && actorName) {
      auditService.recordAudit({
        action: "ResidentUpdated",
        module: "student",
        entityId: student.id,
        summary: `Updated profile details for ${student.name}.`,
        actorName,
      });
    }
  },

  updateTenantSelfProfile: async (
    studentId: string,
    updates: {
      phone?: string;
      emergencyContactName?: string;
      emergencyContactPhone?: string;
      currentAddress?: string;
      permanentAddress?: string;
      collegeOrEmployer?: string;
      photo?: string;
      preferredLanguage?: "en" | "hi" | "te";
      notificationPreferences?: Student["notificationPreferences"];
      communicationPreferences?: Student["communicationPreferences"];
    }
  ): Promise<Student> => {
    const list = studentService.getStudents();
    const existing = list.find((s) => s.id === studentId);
    if (!existing) {
      throw new Error("Resident profile not found.");
    }
    const cleanPhone = updates.phone !== undefined ? updates.phone.trim() : existing.phone;
    if (updates.phone !== undefined && cleanPhone.replace(/\D/g, "").length < 7) {
      throw new Error("Enter a valid contact phone number (at least 7 digits).");
    }

    const updated: Student = {
      ...existing,
      phone: cleanPhone || existing.phone,
      emergencyContactName:
        updates.emergencyContactName !== undefined
          ? updates.emergencyContactName.trim()
          : existing.emergencyContactName,
      emergencyContactPhone:
        updates.emergencyContactPhone !== undefined
          ? updates.emergencyContactPhone.trim()
          : existing.emergencyContactPhone,
      currentAddress:
        updates.currentAddress !== undefined ? updates.currentAddress.trim() : existing.currentAddress,
      permanentAddress:
        updates.permanentAddress !== undefined
          ? updates.permanentAddress.trim()
          : existing.permanentAddress,
      collegeOrEmployer:
        updates.collegeOrEmployer !== undefined
          ? updates.collegeOrEmployer.trim()
          : existing.collegeOrEmployer,
      photo: updates.photo !== undefined ? updates.photo : existing.photo,
      preferredLanguage: updates.preferredLanguage ?? existing.preferredLanguage,
      notificationPreferences: updates.notificationPreferences
        ? { ...existing.notificationPreferences, ...updates.notificationPreferences }
        : existing.notificationPreferences,
      communicationPreferences: updates.communicationPreferences
        ? { ...existing.communicationPreferences, ...updates.communicationPreferences }
        : existing.communicationPreferences,
    };

    const nextList = list.map((s) => (s.id === studentId ? updated : s));
    studentService.saveStudents(nextList);
    try {
      await cloudSyncService.persistDoc(
        "students",
        updated.id,
        updated as unknown as Record<string, unknown>,
        { throwOnError: true }
      );
    } catch (err) {
      studentService.saveStudents(list);
      throw err;
    }
    return updated;
  },

  deleteStudent: (id: string): void => {
    const list = studentService.getStudents();
    const target = list.find((s) => s.id === id);
    studentService.saveStudents(list.filter((s) => s.id !== id));
    void cloudSyncService.removeDoc("students", id);
    auditService.recordAudit({
      action: "StudentDeleted",
      module: "student",
      entityId: id,
      summary: `Resident record removed (${target?.name || id}).`,
    });

    // Release allocated bed
    if (target) {
      const beds = propertyService.getBeds();
      const bed = beds.find((b) => b.id === target.bedId);
      if (bed && (!bed.occupiedByStudentId || bed.occupiedByStudentId === id)) {
        propertyService.updateBed({ ...bed, status: "Available", occupiedByStudentId: null });
      }
    }
  },

  deleteStudentAtomic: async (
    studentId: string,
    operator = "Owner",
    options?: { actorRole?: UserRole | string }
  ): Promise<void> => {
    if (options?.actorRole) {
      const perms = getPermissionsForRole(options.actorRole);
      if (!perms.includes("manage:system")) {
        throw new Error("Only hostel Owner / Org Admin can permanently delete a resident record.");
      }
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const firestore = db;
    if (!cloudSyncService.isCloudEnabled() || !firestore || !hostelId) {
      studentService.deleteStudent(studentId);
      return;
    }

    const existing = studentService.getStudent(studentId);
    const studentRef = doc(firestore, "hostels", hostelId, "students", studentId);

    const releasedBed = await runTransaction(firestore, async (transaction) => {
      const stuSnap = await transaction.get(studentRef);
      const stuData = stuSnap.exists() ? (stuSnap.data() as Student) : existing;
      const bedId = stuData?.bedId;
      const bedRef = bedId ? doc(firestore, "hostels", hostelId, "beds", bedId) : null;
      const bedSnap = bedRef ? await transaction.get(bedRef) : null;

      let nextBed: Bed | null = null;
      if (bedRef && bedSnap && bedSnap.exists()) {
        const bedData = bedSnap.data() as Bed;
        if (!bedData.occupiedByStudentId || bedData.occupiedByStudentId === studentId) {
          transaction.update(bedRef, {
            status: "Available",
            occupiedByStudentId: null,
            reservedById: null,
            cloudUpdatedAt: serverTimestamp(),
          });
          nextBed = { ...bedData, status: "Available", occupiedByStudentId: null };
        }
      }
      if (stuSnap.exists()) {
        transaction.delete(studentRef);
      }
      return nextBed;
    });

    const filtered = studentService.getStudents().filter((s) => s.id !== studentId);
    studentService.saveStudents(filtered);
    if (releasedBed) {
      propertyService.syncBedLocal(releasedBed);
    }
    auditService.recordAudit({
      action: "StudentDeleted",
      module: "student",
      entityId: studentId,
      summary: `Permanently removed resident record (${existing?.name || studentId}).`,
      actorName: operator,
    });
  },

  addStudentActivity: (studentId: string, action: string, notes?: string, operator = "Warden Operator"): void => {
    const list = studentService.getStudents();
    const updated = list.map((s) => {
      if (s.id === studentId) {
        return {
          ...s,
          activities: [
            ...s.activities,
            { id: `ACT-${Math.random().toString(36).substr(2, 9)}`, timestamp: new Date().toISOString(), action, notes, operator },
          ],
        };
      }
      return s;
    });
    studentService.saveStudents(updated);
  },

  addStudentNote: (studentId: string, noteText: string, operator = "Warden Operator"): void => {
    const list = studentService.getStudents();
    const updated = list.map((s) => {
      if (s.id === studentId) {
        return {
          ...s,
          notes: [
            ...s.notes,
            { id: `NTE-${Math.random().toString(36).substr(2, 9)}`, timestamp: new Date().toISOString(), operator, noteText },
          ],
        };
      }
      return s;
    });
    studentService.saveStudents(updated);
    const updatedStudent = updated.find((s) => s.id === studentId);
    if (updatedStudent) {
      void cloudSyncService.persistDoc(
        "students",
        updatedStudent.id,
        updatedStudent as unknown as Record<string, unknown>
      );
    }
  },

  transferRoom: (studentId: string, newBuildingId: string, newRoomId: string, newBedId: string, operator = "Warden Operator"): void => {
    const list = studentService.getStudents();
    const student = list.find((s) => s.id === studentId);
    if (!student) return;

    const oldBedId = student.bedId;

    // Update accommodation links
    const updated = list.map((s) => {
      if (s.id === studentId) {
        return {
          ...s,
          buildingId: newBuildingId,
          roomId: newRoomId,
          bedId: newBedId,
          activities: [
            ...s.activities,
            { 
              id: `ACT-${Date.now()}`, 
              timestamp: new Date().toISOString(), 
              action: "Room Transfer Processed", 
              notes: `Transferred from Bed ${oldBedId} to Bed ${newBedId}`, 
              operator 
            }
          ]
        };
      }
      return s;
    });

    studentService.saveStudents(updated);
    const transferred = updated.find((s) => s.id === studentId);
    if (transferred) {
      void cloudSyncService.persistDoc(
        "students",
        transferred.id,
        transferred as unknown as Record<string, unknown>
      );
      auditService.recordAudit({
        action: "StudentTransferred",
        module: "student",
        entityId: studentId,
        summary: `Transferred ${transferred.name} from Bed ${oldBedId} to Bed ${newBedId}.`,
        actorName: operator,
      });
    }

    // Sync Bed statuses in property explorer database
    const beds = propertyService.getBeds();
    
    // Release old bed
    const oldBed = beds.find((b) => b.id === oldBedId);
    if (oldBed) {
      propertyService.updateBed({ ...oldBed, status: "Available", occupiedByStudentId: null });
    }

    // Claim new bed
    const newBed = beds.find((b) => b.id === newBedId);
    if (newBed) {
      propertyService.updateBed({
        ...newBed,
        status: "Occupied",
        occupiedByStudentId: studentId,
        reservedById: null,
      });
    }
  },

  transferStudentBed: (
    studentId: string,
    newBedId: string,
    operator = "Warden Operator",
    options?: { actorRole?: UserRole | string; authorizedPropertyIds?: Set<string> }
  ): void => {
    if (options?.actorRole) {
      const perms = getPermissionsForRole(options.actorRole);
      if (!perms.includes("write:operations")) {
        throw new Error("Permission denied: your role cannot transfer residents between beds.");
      }
    }
    const current = studentService.getStudent(studentId);
    if (!current) {
      throw new Error("Resident was not found.");
    }
    if (current.stage === "Archived" || current.status === "Inactive") {
      throw new Error("Cannot transfer an archived or checked-out resident.");
    }
    if (current.bedId === newBedId) {
      throw new Error("Resident is already assigned to this bed.");
    }
    const bed = propertyService.getBeds().find((b) => b.id === newBedId);
    if (!bed) {
      throw new Error("Target bed was not found.");
    }
    if (bed.status !== "Available" && bed.status !== "Reserved") {
      throw new Error(`Target bed ${bed.bedNumber} is currently ${bed.status} and cannot be assigned.`);
    }
    const occupiedByOther = studentService
      .getStudents()
      .find((s) => s.id !== studentId && s.bedId === newBedId && s.status === "Active" && s.stage !== "Archived");
    if (occupiedByOther) {
      throw new Error(`Target bed is already assigned to active resident ${occupiedByOther.name}.`);
    }

    const room = propertyService.getRooms().find((r) => r.id === bed.roomId);
    const floor = room ? propertyService.getFloors().find((f) => f.id === room.floorId) : undefined;
    const buildingId = floor?.buildingId || "";
    const building = propertyService.getBuildings().find((b) => b.id === buildingId);
    const roomId = room?.id || bed.roomId;

    if (
      options?.authorizedPropertyIds &&
      options.authorizedPropertyIds.size > 0 &&
      building?.hostelId &&
      !options.authorizedPropertyIds.has(building.hostelId)
    ) {
      throw new Error("Cannot transfer resident to a property outside your authorized scope.");
    }
    if (current.propertyId && building?.hostelId && current.propertyId !== building.hostelId) {
      throw new Error("Cross-property bed transfers require checking out and admitting to the destination property.");
    }
    propertyService.validateGenderCompatibility(roomId, current.gender);

    studentService.transferRoom(studentId, buildingId, roomId, newBedId, operator);

    propertyService.recordOccupancyHistory({
      roomId: current.roomId,
      bedId: current.bedId,
      studentId,
      studentName: current.name,
      action: "TransferredOut",
      actor: operator,
    });
    propertyService.recordOccupancyHistory({
      roomId,
      roomNumber: room?.roomNumber,
      bedId: newBedId,
      studentId,
      studentName: current.name,
      action: "TransferredIn",
      actor: operator,
    });

    const student = studentService.getStudent(studentId);
    void eventBus.publish({
      eventType: "StudentTransferred",
      user: operator,
      module: "student",
      entityId: studentId,
      payloadSummary: `${student?.name || studentId} transferred to Room ${room?.roomNumber || roomId} · ${bed.bedNumber}`,
      payload: { studentId, newBuildingId: buildingId, newRoomId: roomId, newBedId },
    });
  },

  transferStudentBedAtomic: async (
    studentId: string,
    newBedId: string,
    operator = "Warden Operator",
    options?: { actorRole?: UserRole | string; authorizedPropertyIds?: Set<string> }
  ): Promise<void> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      studentService.transferStudentBed(studentId, newBedId, operator, options);
      return;
    }

    if (options?.actorRole) {
      const perms = getPermissionsForRole(options.actorRole);
      if (!perms.includes("write:operations")) {
        throw new Error("Permission denied: your role cannot transfer residents between beds.");
      }
    }

    const current = studentService.getStudent(studentId);
    if (!current) {
      throw new Error("Resident was not found.");
    }
    if (current.stage === "Archived" || current.status === "Inactive") {
      throw new Error("Cannot transfer an archived or checked-out resident.");
    }
    if (current.bedId === newBedId) {
      throw new Error("Resident is already assigned to this bed.");
    }

    const bed = propertyService.getBeds().find((b) => b.id === newBedId);
    if (!bed) {
      throw new Error("Target bed was not found.");
    }
    const room = propertyService.getRooms().find((r) => r.id === bed.roomId);
    const floor = room ? propertyService.getFloors().find((f) => f.id === room.floorId) : undefined;
    const buildingId = floor?.buildingId || "";
    const building = propertyService.getBuildings().find((b) => b.id === buildingId);
    const roomId = room?.id || bed.roomId;

    if (
      options?.authorizedPropertyIds &&
      options.authorizedPropertyIds.size > 0 &&
      building?.hostelId &&
      !options.authorizedPropertyIds.has(building.hostelId)
    ) {
      throw new Error("Cannot transfer resident to a property outside your authorized scope.");
    }
    propertyService.validateGenderCompatibility(roomId, current.gender);

    const studentRef = doc(db, "hostels", hostelId, "students", studentId);
    const newBedRef = doc(db, "hostels", hostelId, "beds", newBedId);
    const oldBedId = current.bedId;
    const oldBedRef =
      oldBedId && oldBedId !== newBedId ? doc(db, "hostels", hostelId, "beds", oldBedId) : null;

    const txResult = await runTransaction(db, async (transaction) => {
      const [studentSnap, newBedSnap, oldBedSnap] = await Promise.all([
        transaction.get(studentRef),
        transaction.get(newBedRef),
        oldBedRef ? transaction.get(oldBedRef) : Promise.resolve(null),
      ]);

      if (!studentSnap.exists()) {
        throw new Error("Resident record not found in cloud database.");
      }
      const studentData = studentSnap.data() as Student;
      if (studentData.stage === "Archived" || studentData.status === "Inactive") {
        throw new Error("Cannot transfer an archived or checked-out resident.");
      }
      if (!newBedSnap.exists()) {
        throw new Error("Target bed was not found in cloud database.");
      }
      const newBedData = newBedSnap.data() as Bed;
      if (newBedData.status !== "Available" && newBedData.status !== "Reserved") {
        throw new Error(`Target bed ${newBedData.bedNumber} is currently ${newBedData.status} and cannot be assigned.`);
      }
      if (newBedData.occupiedByStudentId && newBedData.occupiedByStudentId !== studentId) {
        throw new Error(`Target bed ${newBedData.bedNumber} was just allocated to another resident.`);
      }

      const nextActivities = [
        ...(studentData.activities || []),
        {
          id: `ACT-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "Room Transfer Processed",
          notes: `Transferred from Bed ${studentData.bedId} to Bed ${newBedId}`,
          operator,
        },
      ];

      transaction.update(studentRef, {
        buildingId,
        roomId,
        bedId: newBedId,
        activities: nextActivities,
        cloudUpdatedAt: serverTimestamp(),
      });

      transaction.update(newBedRef, {
        status: "Occupied",
        occupiedByStudentId: studentId,
        reservedById: null,
        cloudUpdatedAt: serverTimestamp(),
      });

      let releasedOldBed: Bed | null = null;
      if (oldBedRef && oldBedSnap && oldBedSnap.exists()) {
        const oldBedData = oldBedSnap.data() as Bed;
        if (!oldBedData.occupiedByStudentId || oldBedData.occupiedByStudentId === studentId) {
          transaction.update(oldBedRef, {
            status: "Available",
            occupiedByStudentId: null,
            cloudUpdatedAt: serverTimestamp(),
          });
          releasedOldBed = { ...oldBedData, status: "Available", occupiedByStudentId: null };
        }
      }

      return {
        updatedStudent: {
          ...studentData,
          buildingId,
          roomId,
          bedId: newBedId,
          activities: nextActivities,
        },
        claimedNewBed: { ...newBedData, status: "Occupied" as const, occupiedByStudentId: studentId },
        releasedOldBed,
      };
    });

    const list = studentService.getStudents().map((s) => (s.id === studentId ? txResult.updatedStudent : s));
    studentService.saveStudents(list);
    propertyService.syncBedLocal(txResult.claimedNewBed);
    if (txResult.releasedOldBed) {
      propertyService.syncBedLocal(txResult.releasedOldBed);
    }

    propertyService.recordOccupancyHistory({
      roomId: current.roomId,
      bedId: current.bedId,
      studentId,
      studentName: txResult.updatedStudent.name,
      action: "TransferredOut",
      actor: operator,
    });
    propertyService.recordOccupancyHistory({
      roomId,
      roomNumber: room?.roomNumber,
      bedId: newBedId,
      studentId,
      studentName: txResult.updatedStudent.name,
      action: "TransferredIn",
      actor: operator,
    });

    auditService.recordAudit({
      action: "StudentTransferred",
      module: "student",
      entityId: studentId,
      summary: `Transferred ${txResult.updatedStudent.name} from Bed ${oldBedId} to Bed ${newBedId}.`,
      actorName: operator,
    });
    await eventBus.publish({
      eventType: "StudentTransferred",
      user: operator,
      module: "student",
      entityId: studentId,
      payloadSummary: `${txResult.updatedStudent.name} transferred to Room ${room?.roomNumber || roomId} · ${bed.bedNumber}`,
      payload: { studentId, newBuildingId: buildingId, newRoomId: roomId, newBedId },
    });
  },

  checkoutStudent: (studentId: string, notes = "Checkout finalized by Operator", operator = "Warden Operator"): void => {
    const student = studentService.getStudent(studentId);
    if (!student) {
      throw new Error("Resident not found.");
    }
    if (student.stage === "Archived") {
      throw new Error("Resident has already been checked out and archived.");
    }

    const updatedStudent: Student = {
      ...student,
      stage: "Archived",
      status: "Inactive",
      activities: [
        ...student.activities,
        {
          id: `ACT-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "Checkout Workflow Finalized",
          operator,
          notes,
        },
      ],
    };
    studentService.updateStudent(updatedStudent, operator, { skipAudit: true });

    const bed = propertyService.getBeds().find((b) => b.id === student.bedId);
    if (bed) {
      propertyService.updateBed({ ...bed, status: "Available", occupiedByStudentId: null });
    }

    void eventBus.publish({
      eventType: "StudentArchived",
      user: operator,
      module: "student",
      entityId: student.id,
      payloadSummary: `Resident ${student.name} checked out and archived.`,
      payload: {
        studentId: student.id,
        studentName: student.name,
        checkoutDate: new Date().toISOString().split("T")[0],
        alreadyArchived: true,
      },
    });
    auditService.recordAudit({
      action: "StudentArchived",
      module: "student",
      entityId: student.id,
      summary: `Resident ${student.name} checked out and archived.`,
      actorName: operator,
    });
  },

  checkoutStudentAtomic: async (
    studentId: string,
    notes = "Checkout finalized by Operator",
    operator = "Warden Operator"
  ): Promise<void> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      studentService.checkoutStudent(studentId, notes, operator);
      return;
    }

    const localStudent = studentService.getStudent(studentId);
    if (!localStudent) {
      throw new Error("Resident not found.");
    }
    if (localStudent.stage === "Archived") {
      throw new Error("Resident has already been checked out and archived.");
    }

    const studentRef = doc(db, "hostels", hostelId, "students", studentId);
    const bedRef = localStudent.bedId ? doc(db, "hostels", hostelId, "beds", localStudent.bedId) : null;

    const txResult = await runTransaction(db, async (transaction) => {
      const [studentSnap, bedSnap] = await Promise.all([
        transaction.get(studentRef),
        bedRef ? transaction.get(bedRef) : Promise.resolve(null),
      ]);

      if (!studentSnap.exists()) {
        throw new Error("Resident not found in cloud database.");
      }
      const studentData = studentSnap.data() as Student;
      if (studentData.stage === "Archived") {
        throw new Error("Resident has already been checked out and archived.");
      }

      const nextActivities = [
        ...(studentData.activities || []),
        {
          id: `ACT-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "Checkout Workflow Finalized",
          operator,
          notes,
        },
      ];

      transaction.update(studentRef, {
        stage: "Archived",
        status: "Inactive",
        activities: nextActivities,
        cloudUpdatedAt: serverTimestamp(),
      });

      let releasedBed: Bed | null = null;
      if (bedRef && bedSnap && bedSnap.exists()) {
        const bedData = bedSnap.data() as Bed;
        if (!bedData.occupiedByStudentId || bedData.occupiedByStudentId === studentId) {
          transaction.update(bedRef, {
            status: "Available",
            occupiedByStudentId: null,
            cloudUpdatedAt: serverTimestamp(),
          });
          releasedBed = { ...bedData, status: "Available", occupiedByStudentId: null };
        }
      }

      return {
        archivedStudent: {
          ...studentData,
          stage: "Archived" as const,
          status: "Inactive" as const,
          activities: nextActivities,
        },
        releasedBed,
      };
    });

    const list = studentService
      .getStudents()
      .map((s) => (s.id === studentId ? txResult.archivedStudent : s));
    studentService.saveStudents(list);
    if (txResult.releasedBed) {
      propertyService.syncBedLocal(txResult.releasedBed);
    }

    await eventBus.publish({
      eventType: "StudentArchived",
      user: operator,
      module: "student",
      entityId: studentId,
      payloadSummary: `Resident ${txResult.archivedStudent.name} checked out and archived.`,
      payload: {
        studentId,
        studentName: txResult.archivedStudent.name,
        checkoutDate: new Date().toISOString().split("T")[0],
        alreadyArchived: true,
      },
    });
    auditService.recordAudit({
      action: "StudentArchived",
      module: "student",
      entityId: studentId,
      summary: `Resident ${txResult.archivedStudent.name} checked out and archived.`,
      actorName: operator,
    });
  },
};

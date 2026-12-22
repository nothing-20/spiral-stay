import { Student } from "../types/student";
import { propertyService } from "./propertyService";
import { eventBus } from "./eventBus";
import { cloudSyncService } from "./cloudSyncService";
import { auditService } from "./auditService";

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
      propertyService.updateBed({ ...targetBed, status: "Occupied" });
    }

    return newStudent;
  },

  updateStudent: (student: Student, actorName?: string): void => {
    const list = studentService.getStudents();
    const prev = list.find((s) => s.id === student.id);
    const updated = list.map((s) => (s.id === student.id ? student : s));
    studentService.saveStudents(updated);
    void cloudSyncService.persistDoc(
      "students",
      student.id,
      student as unknown as Record<string, unknown>
    );
    if (prev && actorName) {
      auditService.recordAudit({
        action: "ResidentUpdated",
        module: "student",
        entityId: student.id,
        summary: `Updated profile details for ${student.name}.`,
        actorName,
      });
    }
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
      if (bed) {
        propertyService.updateBed({ ...bed, status: "Available" });
      }
    }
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
      propertyService.updateBed({ ...oldBed, status: "Available" });
    }

    // Claim new bed
    const newBed = beds.find((b) => b.id === newBedId);
    if (newBed) {
      propertyService.updateBed({ ...newBed, status: "Occupied" });
    }
  },

  transferStudentBed: (studentId: string, newBedId: string, operator = "Warden Operator"): void => {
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
    const roomId = room?.id || bed.roomId;

    studentService.transferRoom(studentId, buildingId, roomId, newBedId, operator);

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
    studentService.updateStudent(updatedStudent);

    const bed = propertyService.getBeds().find((b) => b.id === student.bedId);
    if (bed) {
      propertyService.updateBed({ ...bed, status: "Available" });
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
};

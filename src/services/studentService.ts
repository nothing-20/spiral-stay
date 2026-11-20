import { Student, StudentActivity, StudentNote } from "../types/student";
import { propertyService } from "./propertyService";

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
    return data ? JSON.parse(data) : SEED_STUDENTS;
  },

  saveStudents: (list: Student[]): void => {
    localStorage.setItem(STUDENTS_KEY, JSON.stringify(list));
  },

  addStudent: (s: Omit<Student, "id" | "joinedAt" | "activities" | "notes">): Student => {
    const list = studentService.getStudents();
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

    // Force claim bed status in property system
    const beds = propertyService.getBeds();
    const bed = beds.find((b) => b.id === s.bedId);
    if (bed) {
      propertyService.updateBed({ ...bed, status: "Occupied" });
    }

    return newStudent;
  },

  updateStudent: (student: Student): void => {
    const list = studentService.getStudents();
    const updated = list.map((s) => (s.id === student.id ? student : s));
    studentService.saveStudents(updated);
  },

  deleteStudent: (id: string): void => {
    const list = studentService.getStudents();
    const target = list.find((s) => s.id === id);
    studentService.saveStudents(list.filter((s) => s.id !== id));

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
};

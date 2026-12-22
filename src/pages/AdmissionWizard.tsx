import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { propertyService } from "../services/propertyService";
import { studentService } from "../services/studentService";
import { configService } from "../services/configService";
import { eventBus } from "../services/eventBus";
import { storageService } from "../services/storageService";
import { useToast } from "../hooks/useToast";
import { Card, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { 
  ArrowLeft, 
  ArrowRight, 
  CheckCircle, 
  FileText, 
  User, 
  Building, 
  FileCheck, 
  CreditCard, 
  Sparkles, 
  AlertTriangle,
  Check,
  ShieldCheck,
  Camera,
  Upload,
  X
} from "lucide-react";

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const AdmissionWizard: React.FC = () => {
  const toast = useToast();
  const navigate = useNavigate();

  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- WIZARD FORM STATE ---
  // Step 1: Identity
  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [dob, setDob] = useState("2003-08-15");
  const [gender, setGender] = useState("Male");
  const [guardian, setGuardian] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Step 2: Documents
  const [aadhaarUploaded, setAadhaarUploaded] = useState(false);
  const [agreementUploaded, setAgreementUploaded] = useState(false);

  // Step 3: Accommodation
  const [selectedBuilding, setSelectedBuilding] = useState("");
  const [selectedRoom, setSelectedRoom] = useState("");
  const [selectedBed, setSelectedBed] = useState("");

  // Step 4: Financial Setup
  const [selectedPlanId, setSelectedPlanId] = useState(() => configService.getRentPlans()[0]?.id ?? "");
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [additionalMealCharges, setAdditionalMealCharges] = useState(false);

  // Step 5: Agreement
  const [digitalAcceptance, setDigitalAcceptance] = useState(false);
  const [typedSignature, setTypedSignature] = useState("");

  // Step 6: Payment
  const [depositAmountCollected, setDepositAmountCollected] = useState<number>(
    () => configService.getRentPlans()[0]?.deposit ?? 0
  );
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [paymentRef, setPaymentRef] = useState("");

  // --- CAMERA WEBCAM CONTROLLERS ---
  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError("Camera API is not supported in this browser. Please upload a photo file instead.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false
      });
      streamRef.current = stream;
      setIsCameraActive(true);
    } catch (err: unknown) {
      console.error("Camera access error:", err);
      setCameraError(err instanceof Error ? err.message : "Permission to access camera was denied. Please allow camera permissions or upload an image.");
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const width = video.videoWidth || 320;
    const height = video.videoHeight || 240;
    
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      setPhotoData(dataUrl);
      stopCamera();
      toast.success("Resident photo captured successfully!");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast.warning("Photo file size exceeds 5MB limit. Please choose a smaller image.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setPhotoData(reader.result as string);
        toast.success("Photo uploaded successfully!");
      };
      reader.readAsDataURL(file);
    }
  };

  const clearPhoto = () => {
    stopCamera();
    setPhotoData(null);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // --- LOAD DIRECTORY SEEDS ---
  const buildings = useMemo(() => propertyService.getBuildings(), []);
  const floors = useMemo(() => propertyService.getFloors(), []);
  const rooms = useMemo(() => propertyService.getRooms(), []);
  const rentPlans = useMemo(() => configService.getRentPlans(), []);
  const existingStudents = useMemo(() => studentService.getStudents(), []);

  // Sync deposit values when plan updates
  const handlePlanChange = (planId: string) => {
    setSelectedPlanId(planId);
    const plan = rentPlans.find(p => p.id === planId);
    if (plan) {
      setDepositAmountCollected(plan.deposit);
    }
  };

  // --- SMART LOGIC checks ---
  // Duplicate Phone warning
  const isDuplicatePhone = useMemo(() => {
    if (!phone) return false;
    return existingStudents.some(s => s.phone.replace(/[^0-9]/g, "") === phone.replace(/[^0-9]/g, ""));
  }, [phone, existingStudents]);

  // Recommended rooms based on vacant bed availability
  const recommendedRooms = useMemo(() => {
    if (!selectedBuilding) return [];

    // Resolve rooms in building via floors
    const bldFloorIds = new Set(floors.filter(f => f.buildingId === selectedBuilding).map(f => f.id));
    const bldRooms = rooms.filter(r => bldFloorIds.has(r.floorId));
    const beds = propertyService.getBeds();

    return bldRooms.map(room => {
      const roomBeds = beds.filter(b => b.roomId === room.id);
      const vacantBeds = roomBeds.filter(b => b.status === "Available");
      const occupancyRate = roomBeds.length > 0 ? Math.round(((roomBeds.length - vacantBeds.length) / roomBeds.length) * 100) : 0;

      return {
        ...room,
        vacantCount: vacantBeds.length,
        occupancyRate,
        firstVacantBed: vacantBeds[0] ? vacantBeds[0].id : null,
        firstVacantBedNo: vacantBeds[0] ? vacantBeds[0].bedNumber : ""
      };
    }).filter(r => r.vacantCount > 0).slice(0, 3); // recommend top 3 vacant rooms
  }, [selectedBuilding, floors, rooms]);

  const selectRecommendedRoom = (roomId: string, bedId: string) => {
    setSelectedRoom(roomId);
    setSelectedBed(bedId);
    toast.info("Selected recommended room assignment.");
  };

  // Ledger preview calculations
  const ledgerPreview = useMemo(() => {
    const plan = rentPlans.find(p => p.id === selectedPlanId);
    const roomObj = rooms.find(r => r.id === selectedRoom);
    const baseRent = plan?.rent ?? roomObj?.rent ?? 9500;
    const deposit = plan ? plan.deposit : 0;
    const additional = additionalMealCharges ? 2500 : 0;
    const totalMonthly = Math.max(0, baseRent + additional - discountAmount);

    return {
      deposit,
      baseRent,
      additional,
      discountAmount,
      totalMonthly,
    };
  }, [selectedPlanId, selectedRoom, rooms, discountAmount, additionalMealCharges, rentPlans]);

  // Estimated completion time helper
  const stepsMeta = {
    1: { name: "Identity Details", est: "2.5 min left" },
    2: { name: "Audit Documents", est: "2.0 min left" },
    3: { name: "Accommodation", est: "1.5 min left" },
    4: { name: "Financial Setup", est: "1.0 min left" },
    5: { name: "Admission Agreement", est: "45s left" },
    6: { name: "Post Deposit Payment", est: "20s left" },
    7: { name: "Summary Validation", est: "5s left" },
    8: { name: "Admission Authorized", est: "Completed" },
  };

  const handleNextStep = () => {
    setCurrentStep(prev => (prev < 8 ? (prev + 1) : prev) as WizardStep);
  };

  const handlePrevStep = () => {
    setCurrentStep(prev => (prev > 1 ? (prev - 1) : prev) as WizardStep);
  };

  // AUTHORIZE ADMISSION SUBMIT
  const handleAuthorizeAdmission = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    toast.info("Registering profile databases, occupying beds, and generating financial ledger...");

    const targetBed = selectedBed || "BD-102-A";
    const targetRoom = selectedRoom || propertyService.getBeds().find(b => b.id === targetBed)?.roomId || "RM-102";
    const targetFloor = floors.find(f => f.id === rooms.find(r => r.id === targetRoom)?.floorId);
    const targetBuilding = selectedBuilding || targetFloor?.buildingId || "BLD-A";
    const normalizedGender: "Male" | "Female" | "Other" =
      gender === "Female" || gender === "Other" ? gender : "Male";

    try {
      let resolvedPhotoUrl = photoData || undefined;
      if (photoData && photoData.startsWith("data:image/")) {
        resolvedPhotoUrl = await storageService.uploadResidentPhoto(
          email || studentName || "resident",
          photoData
        );
      }

      // 1. Atomically admit resident and claim target bed
      const createdStudent = await studentService.admitStudentAtomic({
        name: studentName || "Resident Tenant",
        photo: resolvedPhotoUrl,
        email: email || "resident@hostelos.com",
        phone: phone || "+91 99000 00000",
        dob: dob || "2003-08-15",
        gender: normalizedGender,
        parentName: guardian || "Guardian",
        parentPhone: emergencyContact || phone || "+91 99000 00000",
        parentRelation: "Guardian",
        emergencyContactName: guardian || undefined,
        emergencyContactPhone: emergencyContact || undefined,
        stage: "Active Resident",
        status: "Active",
        aadhaarUploaded,
        collegeIdUploaded: agreementUploaded,
        agreementUploaded,
        buildingId: targetBuilding,
        roomId: targetRoom,
        bedId: targetBed,
        rentPlanId: selectedPlanId || "RP-1",
        depositPaid: Number(depositAmountCollected || 0),
        outstandingBalance: 0,
      });

      // 2. Dispatch StudentAdmitted Event (eventRegistrar skips duplicate student creation when studentId exists)
      await eventBus.publish({
        eventType: "StudentAdmitted",
        user: "Receptionist Warden",
        module: "student",
        entityId: createdStudent.id,
        payloadSummary: `Guided Admission complete: ${createdStudent.name} allocated Bed ${targetBed}`,
        payload: {
          studentId: createdStudent.id,
          studentName: createdStudent.name,
          studentPhone: createdStudent.phone,
          buildingId: targetBuilding,
          roomId: targetRoom,
          bedId: targetBed,
          rentPlanId: createdStudent.rentPlanId,
          depositPaid: depositAmountCollected,
          depositCollected: depositAmountCollected,
          paymentMethod
        }
      });

      toast.success("Hostel admission authorized successfully!");
      setCurrentStep(8); // completed
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed processing admission.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto select-none text-xs font-semibold">
      
      {/* Wizard timeline header progress bar */}
      <Card className="border-border/60">
        <CardContent className="p-4 flex justify-between items-center bg-neutral-50/20">
          <div>
            <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wide">Digital Onboarding Wizard</span>
            <h2 className="text-sm font-display font-semibold text-neutral-800">
              Admission Progress: {stepsMeta[currentStep].name}
            </h2>
          </div>
          <div className="text-right text-[10px]">
            <span className="text-muted-foreground block font-normal">Estimated remaining:</span>
            <span className="font-bold text-primary font-mono">{stepsMeta[currentStep].est}</span>
          </div>
        </CardContent>
        {/* Step line indicator */}
        <div className="h-1 bg-neutral-100 flex">
          <div 
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${(currentStep / 8) * 100}%` }}
          />
        </div>
      </Card>

      {/* Main Splits layout: steps timeline indicator + form view panels */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 sm:gap-6">
        
        {/* DESKTOP LEFT STEPS DIRECTORY TIMELINE (≥md) */}
        <div className="hidden md:block md:col-span-1 space-y-2">
          {Object.entries(stepsMeta).map(([stepNo, meta]) => {
            const num = Number(stepNo);
            const isCompleted = currentStep > num;
            const isActive = currentStep === num;
            
            return (
              <div 
                key={stepNo} 
                onClick={() => setCurrentStep(num as WizardStep)}
                className={`p-2.5 rounded-xl border transition-all flex items-center space-x-2.5 cursor-pointer hover:border-primary/50 ${
                  isActive ? "border-primary bg-primary/5 text-primary" :
                  isCompleted ? "border-emerald-500/10 bg-emerald-50 text-emerald-800" : "border-border/60 text-muted-foreground bg-transparent hover:bg-neutral-50"
                }`}
              >
                <div className={`h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isActive ? "bg-primary text-white" :
                  isCompleted ? "bg-emerald-500 text-white" : "bg-neutral-100 text-muted-foreground"
                }`}>
                  {isCompleted ? <Check className="h-3 w-3" /> : stepNo}
                </div>
                <span className="text-[10px] font-bold leading-none">{meta.name}</span>
              </div>
            );
          })}
        </div>

        {/* MOBILE STEP INDICATOR BAR (<md) */}
        <div className="md:hidden flex items-center justify-between p-3 rounded-2xl bg-card border border-border/80 shadow-sm">
          <div className="flex items-center space-x-2">
            <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center">
              {currentStep}
            </span>
            <div>
              <span className="text-[10px] text-muted-foreground block leading-none">Step {currentStep} of 8</span>
              <span className="font-bold text-xs text-foreground mt-0.5 block leading-tight">{stepsMeta[currentStep].name}</span>
            </div>
          </div>
          <span className="text-[10px] font-mono text-primary font-bold">{stepsMeta[currentStep].est}</span>
        </div>

        {/* CENTER FORM VIEW PANELS */}
        <div className="md:col-span-3">
          <Card className="border-border/60 min-h-[460px] flex flex-col justify-between shadow-sm">
            <CardContent className="pt-4 sm:pt-6">
              
              {/* STEP 1: IDENTITY */}
              {currentStep === 1 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 1: Bio-Data & Primary Profile details</h3>
                    <User className="h-4 w-4 text-muted-foreground" />
                  </div>
                  
                  {isDuplicatePhone && (
                    <div className="p-3 border rounded-xl border-rose-500/10 bg-rose-50 text-rose-800 flex items-center space-x-2">
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      <span>Warning: A resident is already registered with this phone number.</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5 col-span-2 sm:col-span-1">
                      <Label htmlFor="id-name">Student Full Name</Label>
                      <Input id="id-name" placeholder="Ramesh Kumar" value={studentName} onChange={(e) => setStudentName(e.target.value)} />
                    </div>

                    <div className="space-y-1.5 col-span-2 sm:col-span-1">
                      <Label htmlFor="id-phone">Contact Phone Number</Label>
                      <Input id="id-phone" placeholder="+91 99882 12288" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5 col-span-2 sm:col-span-1">
                      <Label htmlFor="id-email">Email Address</Label>
                      <Input id="id-email" placeholder="ramesh.k@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>

                    <div className="space-y-1.5 col-span-2 sm:col-span-1">
                      <Label htmlFor="id-dob">Date of Birth</Label>
                      <Input id="id-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="id-gender">Gender</Label>
                      <select id="id-gender" value={gender} onChange={(e) => setGender(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="id-guard">Guardian Name</Label>
                      <Input id="id-guard" placeholder="Suresh Kumar" value={guardian} onChange={(e) => setGuardian(e.target.value)} />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="id-emg">Emergency Phone</Label>
                      <Input id="id-emg" placeholder="+91 98321 09823" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} />
                    </div>
                  </div>

                  {/* Photo selector & Live Camera stream section */}
                  <div className="border border-dashed rounded-xl p-4 flex flex-col justify-center items-center text-center bg-neutral-50/30 space-y-3">
                    {photoData ? (
                      <div className="flex flex-col items-center space-y-3">
                        <div className="relative">
                          <img
                            src={photoData}
                            alt="Resident Captured Photo"
                            className="h-28 w-28 object-cover rounded-full border-2 border-primary shadow-md"
                          />
                          <button
                            type="button"
                            onClick={clearPhoto}
                            className="absolute -top-1 -right-1 bg-destructive text-white p-1 rounded-full shadow hover:bg-destructive/90 transition-colors"
                            title="Remove Photo"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center space-x-2 text-emerald-600 font-semibold text-[11px]">
                          <CheckCircle className="h-4 w-4" />
                          <span>Tenant profile avatar photo captured & stored.</span>
                        </div>
                        <div className="flex space-x-2">
                          <Button size="sm" variant="outline" className="h-7 text-[10px] space-x-1 border-border/80" onClick={startCamera}>
                            <Camera className="h-3 w-3" />
                            <span>Retake Photo</span>
                          </Button>
                        </div>
                      </div>
                    ) : isCameraActive ? (
                      <div className="flex flex-col items-center space-y-3 w-full max-w-sm">
                        <div className="relative w-full rounded-xl overflow-hidden border border-primary/50 bg-black shadow-inner">
                          <video
                            ref={(el) => {
                              videoRef.current = el;
                              if (el && streamRef.current && el.srcObject !== streamRef.current) {
                                el.srcObject = streamRef.current;
                                el.play().catch(e => console.error("Camera play error:", e));
                              }
                            }}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-48 object-cover transform -scale-x-100"
                          />
                          <canvas ref={canvasRef} className="hidden" />
                        </div>
                        <div className="flex items-center space-x-2">
                          <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white space-x-1.5 text-xs" onClick={capturePhoto}>
                            <Camera className="h-4 w-4" />
                            <span>Take Snapshot</span>
                          </Button>
                          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={stopCamera}>
                            <span>Cancel</span>
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center space-y-2">
                        <span className="text-[11px] text-muted-foreground font-medium">
                          Capture resident live webcam photo or upload photo file
                        </span>
                        {cameraError && (
                          <div className="text-[10px] text-rose-500 bg-rose-50 border border-rose-200 p-2 rounded-lg max-w-sm font-sans">
                            {cameraError}
                          </div>
                        )}
                        <div className="flex items-center space-x-3 pt-1">
                          <Button size="sm" variant="outline" className="h-8 text-xs font-bold border-primary/40 text-primary hover:bg-primary/5 space-x-1.5" onClick={startCamera}>
                            <Camera className="h-4 w-4" />
                            <span>Open Web Camera</span>
                          </Button>
                          <span className="text-[10px] text-muted-foreground font-bold">OR</span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs font-bold border-border/80 space-x-1.5"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload className="h-4 w-4" />
                            <span>Upload Photo File</span>
                          </Button>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleFileUpload}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* STEP 2: DOCUMENTS AUDIT */}
              {currentStep === 2 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 2: Identity Verification & Documents Upload</h3>
                    <FileText className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="space-y-3">
                    <div className="border rounded-xl p-4 flex justify-between items-center bg-neutral-50/20 border-border/80">
                      <div>
                        <span className="font-semibold block text-neutral-800">Aadhaar National ID Card Copy</span>
                        <span className="text-[10px] text-muted-foreground font-normal">Accepts scan pdf, jpg copy</span>
                      </div>
                      <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                        <input type="checkbox" checked={aadhaarUploaded} onChange={(e) => setAadhaarUploaded(e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4.5 w-4.5" />
                        <span>Aadhaar Uploaded</span>
                      </label>
                    </div>

                    <div className="border rounded-xl p-4 flex justify-between items-center bg-neutral-50/20 border-border/80">
                      <div>
                        <span className="font-semibold block text-neutral-800">College Admission Letter / Internship Signatures</span>
                        <span className="text-[10px] text-muted-foreground font-normal">Accepts verification file proof</span>
                      </div>
                      <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                        <input type="checkbox" checked={agreementUploaded} onChange={(e) => setAgreementUploaded(e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4.5 w-4.5" />
                        <span>Lease Signed Agreement Uploaded</span>
                      </label>
                    </div>
                  </div>

                  {/* Document preview frames */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="border rounded-xl p-3 h-32 flex flex-col justify-center items-center text-center bg-neutral-100/50">
                      {aadhaarUploaded ? (
                        <div className="text-[10px] text-neutral-800 font-mono space-y-1">
                          <CheckCircle className="h-5 w-5 mx-auto text-emerald-600 mb-1" />
                          <span>AADHAAR_PREVIEW.PDF</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-muted-foreground italic">Aadhaar Preview empty.</span>
                      )}
                    </div>

                    <div className="border rounded-xl p-3 h-32 flex flex-col justify-center items-center text-center bg-neutral-100/50">
                      {agreementUploaded ? (
                        <div className="text-[10px] text-neutral-800 font-mono space-y-1">
                          <CheckCircle className="h-5 w-5 mx-auto text-emerald-600 mb-1" />
                          <span>AGREEMENT_SIGN.PDF</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-muted-foreground italic">Agreement Preview empty.</span>
                      )}
                    </div>
                  </div>

                </div>
              )}

              {/* STEP 3: ACCOMMODATION EXPEDITION */}
              {currentStep === 3 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 3: Property Explorer & Room Recommendations</h3>
                    <Building className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="acc-bld">Select Building Block</Label>
                      <select id="acc-bld" value={selectedBuilding} onChange={(e) => setSelectedBuilding(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                        <option value="">Choose block...</option>
                        {buildings.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="acc-bed">Select Vacant Bed</Label>
                      <select id="acc-bed" value={selectedBed} onChange={(e) => {
                        const bed = propertyService.getBeds().find(b => b.id === e.target.value);
                        setSelectedBed(e.target.value);
                        if (bed) setSelectedRoom(bed.roomId);
                      }} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                        <option value="">Select bed position...</option>
                        {propertyService.getBeds().filter(b => b.status === "Available").map((b) => {
                          const rm = rooms.find(r => r.id === b.roomId);
                          return (
                            <option key={b.id} value={b.id}>
                              Room {rm ? rm.roomNumber : "Detail"} - Bed {b.bedNumber}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {/* Recommendations engine */}
                  {selectedBuilding && (
                    <div className="border border-border/85 rounded-xl p-4 space-y-3 bg-neutral-50/10">
                      <span className="block text-[10px] text-primary font-bold uppercase tracking-wider">
                        💡 Smart Room Recommendation Engine
                      </span>
                      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
                        {recommendedRooms.length === 0 ? (
                          <p className="text-[10px] text-muted-foreground italic col-span-3">No vacant slots found matching preferences.</p>
                        ) : (
                          recommendedRooms.map(rm => (
                            <div 
                              key={rm.id} 
                              onClick={() => rm.firstVacantBed && selectRecommendedRoom(rm.id, rm.firstVacantBed)}
                              className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                                selectedRoom === rm.id ? "border-primary bg-primary/5" : "border-border/80 bg-white hover:bg-neutral-50"
                              }`}
                            >
                              <span className="block font-bold text-neutral-800 text-[11px]">Room {rm.roomNumber}</span>
                              <span className="text-[9px] text-muted-foreground block font-mono font-normal mt-0.5">Capacity: {rm.roomType}</span>
                              <span className="text-[10px] font-bold block text-emerald-600 mt-2 font-mono">{rm.vacantCount} vacant bed(s)</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* STEP 4: FINANCIAL SETUP */}
              {currentStep === 4 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 4: Billing Plans & Ledger Preview</h3>
                    <CreditCard className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="fin-plan">Select Rent Plan structure</Label>
                      <select id="fin-plan" value={selectedPlanId} onChange={(e) => handlePlanChange(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                        <option value="">Choose plan...</option>
                        {rentPlans.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} (Deposit ₹{p.deposit.toLocaleString()})</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="fin-disc">Rent Discount Amount (₹)</Label>
                      <Input id="fin-disc" type="number" placeholder="0" value={discountAmount || ""} onChange={(e) => setDiscountAmount(Number(e.target.value))} />
                    </div>
                  </div>

                  <div className="space-y-2 border border-border/80 rounded-xl p-4 bg-neutral-50/15">
                    <Label className="text-[10px] tracking-wider uppercase font-bold text-muted-foreground">Additional Monthly Options</Label>
                    <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                      <input type="checkbox" checked={additionalMealCharges} onChange={(e) => setAdditionalMealCharges(e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4.5 w-4.5" />
                      <span>Include monthly kitchen meal plans (+₹2,500/mo)</span>
                    </label>
                  </div>

                  {/* Smart Ledger preview */}
                  <div className="border border-border/60 rounded-xl p-4 bg-white font-mono text-[11px] leading-relaxed shadow-sm">
                    <span className="block text-[10px] text-neutral-800 font-bold uppercase border-b pb-1 mb-2 font-sans">
                      Provisional Ledger Statement Preview
                    </span>
                    <div className="flex justify-between text-neutral-700"><span>1. Monthly Base Rent:</span> <span>₹{ledgerPreview.baseRent}</span></div>
                    {additionalMealCharges && <div className="flex justify-between text-neutral-700"><span>2. Meal Plan Charge:</span> <span>+₹{ledgerPreview.additional}</span></div>}
                    {discountAmount > 0 && <div className="flex justify-between text-rose-600"><span>3. Executive Discount:</span> <span>-₹{ledgerPreview.discountAmount || discountAmount}</span></div>}
                    <div className="flex justify-between pt-1 border-t font-bold text-neutral-900 mt-2">
                      <span>Provisional Monthly Due:</span> <span>₹{ledgerPreview.totalMonthly}</span>
                    </div>
                    <div className="flex justify-between text-neutral-700 font-bold mt-1 text-[10px]">
                      <span>Refundable Security Deposit:</span> <span>₹{ledgerPreview.deposit}</span>
                    </div>
                  </div>

                </div>
              )}

              {/* STEP 5: AGREEMENT */}
              {currentStep === 5 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 5: Generated Admission Agreement</h3>
                    <FileText className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Agreement Content Preview</Label>
                    <div className="border rounded-xl p-4 h-36 overflow-y-auto text-[10px] font-normal leading-relaxed bg-neutral-50/20 font-mono whitespace-pre-line border-border/80">
                      {`HOSTEL ADMISSION CONTRACT AGREEMENT
                      This contract is executed between HostelOS Residency Management and Resident occupant ${studentName || "[Student Name]"} on ${new Date().toLocaleDateString()}.
                      
                      1. ACCOMMODATION DETAIL:
                      The occupant is assigned bed space linked to Bed ID ${selectedBed || "[Bed]"} in Room ${selectedRoom ? rooms.find(r => r.id === selectedRoom)?.roomNumber : "[Room Number]"}.
                      
                      2. PAYMENT RULES:
                      The monthly billing charges are settled at ₹${ledgerPreview.totalMonthly} payable before the 5th of each calendar month. Late penalties will apply.
                      
                      3. RULES & POLICIES:
                      Occupant accepts that water wastage, inventory damage or failure to clear rent dues will terminate this contract with immediate bed release.`}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="agr-sig">Type Student Name to sign</Label>
                      <Input id="agr-sig" placeholder="e.g. Ramesh Kumar" value={typedSignature} onChange={(e) => setTypedSignature(e.target.value)} />
                    </div>

                    <div className="space-y-2 border border-border/80 rounded-xl p-4 bg-neutral-50/15 flex flex-col justify-center">
                      <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                        <input type="checkbox" checked={digitalAcceptance} onChange={(e) => setDigitalAcceptance(e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4.5 w-4.5" />
                        <span>Resident accepts terms digitally</span>
                      </label>
                    </div>
                  </div>

                </div>
              )}

              {/* STEP 6: PAYMENT COLLECT */}
              {currentStep === 6 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 6: Collect Security Deposit</h3>
                    <CreditCard className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-amt">Collect Deposit Amount (₹)</Label>
                      <Input id="pay-amt" type="number" value={depositAmountCollected || ""} onChange={(e) => setDepositAmountCollected(Number(e.target.value))} />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-met">Payment Method</Label>
                      <select id="pay-met" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                        <option value="UPI">UPI Digital Payment</option>
                        <option value="Cash">Cash Ledger</option>
                        <option value="Bank NEFT">NEFT Bank Transfer</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-ref">Transaction Reference ID</Label>
                      <Input id="pay-ref" placeholder="e.g. TXN-3921838" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} />
                    </div>
                  </div>

                  {/* thermal style preview */}
                  <div className="border border-border/80 rounded-xl p-4 bg-white dark:bg-neutral-900 font-mono text-[11px] leading-relaxed shadow-sm max-w-sm mx-auto">
                    <div className="text-center border-b pb-2 mb-2">
                      <h4 className="font-bold text-xs uppercase">HostelOS Receipt</h4>
                      <span>Admission Deposit Invoice</span>
                    </div>
                    <div className="space-y-0.5">
                      <div><strong>Occupant:</strong> {studentName}</div>
                      <div><strong>Method:</strong> {paymentMethod}</div>
                      <div><strong>Collected:</strong> ₹{depositAmountCollected}</div>
                      <div><strong>Reference:</strong> {paymentRef || "N/A"}</div>
                    </div>
                  </div>

                </div>
              )}

              {/* STEP 7: SUMMARY & REVIEW */}
              {currentStep === 7 && (
                <div className="space-y-4 pt-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-sm">Step 7: Final Review & Validation Audits</h3>
                    <FileCheck className="h-4 w-4 text-muted-foreground" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3 border rounded-xl border-border/80 bg-neutral-50/10">
                      <span className="text-[10px] text-muted-foreground block font-bold">OCCUPANT DETAILS</span>
                      <span className="font-semibold block mt-0.5">{studentName}</span>
                      <span className="text-[10px] text-muted-foreground font-mono block">Phone: {phone} • Gender: {gender}</span>
                    </div>

                    <div className="p-3 border rounded-xl border-border/80 bg-neutral-50/10">
                      <span className="text-[10px] text-muted-foreground block font-bold">BED SPACE ALLOCATION</span>
                      <span className="font-semibold block mt-0.5">
                        Room {rooms.find(r => r.id === selectedRoom)?.roomNumber} - Bed {propertyService.getBeds().find(b => b.id === selectedBed)?.bedNumber}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono block">Plan: {rentPlans.find(p => p.id === selectedPlanId)?.name}</span>
                    </div>
                  </div>

                  {/* Audit summary */}
                  <div className="border border-emerald-500/10 rounded-xl p-4 bg-emerald-50 text-emerald-800 space-y-1">
                    <span className="block text-[10px] text-emerald-600 font-bold uppercase tracking-wider flex items-center space-x-1.5">
                      <ShieldCheck className="h-4.5 w-4.5" />
                      <span>Onboarding Audit passes checklist</span>
                    </span>
                    <ul className="list-disc list-inside text-[10px] font-medium leading-normal space-y-0.5 mt-2">
                      <li>Aadhaar Document copy uploaded check completed ({aadhaarUploaded ? "Passed" : "Audit Pending"})</li>
                      <li>Admission Agreement signatures completed ({typedSignature ? "Signed" : "Muted"})</li>
                      <li>Security Deposit cleared validation (₹{depositAmountCollected} Collected via {paymentMethod})</li>
                    </ul>
                  </div>

                </div>
              )}

              {/* STEP 8: COMPLETE SUCCESS */}
              {currentStep === 8 && (
                <div className="flex flex-col justify-center items-center text-center space-y-4 pt-10 min-h-[300px]">
                  <div className="h-16 w-16 rounded-full bg-emerald-100 flex justify-center items-center text-emerald-600">
                    <Sparkles className="h-8 w-8 animate-pulse" />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <h3 className="font-display font-bold text-lg text-neutral-900">Hostel Onboarding Complete!</h3>
                    <p className="text-xs text-muted-foreground">
                      Bed status has cascade locked to occupied. Rent Ledger generated and first credit transaction logged.
                    </p>
                  </div>
                  <div className="pt-4 flex space-x-2">
                    <Button size="sm" onClick={() => navigate("/dashboard/owner/residents")}>
                      View Resident directory
                    </Button>
                    <Button size="sm" variant="outline" className="border-border/80 text-neutral-800 font-bold" onClick={() => {
                      // reset wizard
                      setCurrentStep(1);
                      setStudentName("");
                      setPhone("");
                      clearPhoto();
                      setAadhaarUploaded(false);
                      setAgreementUploaded(false);
                    }}>
                      Onboard another
                    </Button>
                  </div>
                </div>
              )}

            </CardContent>

            {/* ACTION BOTTOM ROW FOOTER */}
            {currentStep < 8 && (
              <div className="p-4 border-t border-border/40 flex justify-between items-center select-none bg-neutral-50/10">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={handlePrevStep}
                  disabled={currentStep === 1}
                  className="space-x-1 hover:bg-neutral-100 font-bold"
                >
                  <ArrowLeft className="h-4 w-4" /> <span>Back Step</span>
                </Button>

                {currentStep === 7 ? (
                  <Button 
                    size="sm" 
                    disabled={isSubmitting}
                    className="space-x-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-8.5 border-0 shadow"
                    onClick={handleAuthorizeAdmission}
                  >
                    <span>{isSubmitting ? "Allocating..." : "Authorize Admission & Occupy Bed"}</span>
                    <Sparkles className="h-4 w-4 fill-current" />
                  </Button>
                ) : (
                  <Button 
                    size="sm" 
                    className="space-x-1 font-bold h-8.5"
                    onClick={handleNextStep}
                  >
                    <span>Next Step</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            )}

          </Card>
        </div>

      </div>

    </div>
  );
};

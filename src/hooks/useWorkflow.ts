import { useState, useCallback, useMemo } from "react";
import { workflowService, WORKFLOW_TEMPLATES } from "../services/workflowService";
import { WorkflowInstance, WorkflowStep, StepStatus, WorkflowStatus } from "../types/workflow";

export function useWorkflow(initialInstance: WorkflowInstance, onExit: () => void) {
  const [instance, setInstance] = useState<WorkflowInstance>(initialInstance);

  const template = useMemo(() => {
    return WORKFLOW_TEMPLATES.find((t) => t.id === instance.templateId);
  }, [instance.templateId]);

  const steps = useMemo<WorkflowStep[]>(() => {
    if (!template) return [];
    
    // Map status matching currentStepIndex
    return template.steps.map((step, idx) => {
      let status: StepStatus = "Pending";
      if (idx < instance.currentStepIndex) {
        status = "Completed";
      } else if (idx === instance.currentStepIndex) {
        status = instance.status === "Failed" ? "Failed" : "Active";
      }
      return { ...step, status };
    });
  }, [template, instance.currentStepIndex, instance.status]);

  const currentStep = useMemo<WorkflowStep | null>(() => {
    if (steps.length === 0) return null;
    return steps[instance.currentStepIndex] || null;
  }, [steps, instance.currentStepIndex]);

  // Update instance data block (persistent form inputs)
  const updateData = useCallback((key: string, value: unknown) => {
    setInstance((prev) => {
      const nextInst = {
        ...prev,
        data: {
          ...prev.data,
          [key]: value,
        },
      };
      workflowService.saveInstance(nextInst);
      return nextInst;
    });
  }, []);

  // Validation rules check before letting user hit Next
  const validateCurrentStep = useCallback((): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];
    const data = instance.data;

    if (!currentStep) return { isValid: true, errors: [] };

    // Specific step validations
    switch (currentStep.id) {
      // 1. ADMISSION WORKFLOW
      case "adm-info":
        if (!data.studentName) errors.push("Student Name is required.");
        if (!data.studentPhone) errors.push("Contact Phone number is required.");
        break;
      case "adm-docs":
        if (!data.aadhaarChecked && !data.panChecked) {
          errors.push("At least one identification audit checkbox must be checked.");
        }
        break;
      case "adm-property":
        if (!data.buildingId) errors.push("Please select a building block.");
        break;
      case "adm-bed":
        if (!data.bedId) errors.push("Please assign a vacant bed.");
        break;
      case "adm-plan":
        if (!data.rentPlanId) errors.push("Please select a rent plan.");
        break;
      case "adm-payment":
        if (!data.depositPaid || Number(data.depositPaid) <= 0) {
          errors.push("Deposit paid amount must be greater than zero.");
        }
        break;

      // 2. MONTHLY RENT
      case "rc-select":
        if (!data.studentId) errors.push("Please select a resident student.");
        break;
      case "rc-payment":
        if (!data.amountPaid || Number(data.amountPaid) <= 0) {
          errors.push("Payment amount is required.");
        }
        break;

      // 3. CHECKOUT
      case "co-req":
        if (!data.checkoutDate) errors.push("Please select a checkout date.");
        break;
      case "co-inspect":
        if (data.inspectPassed === undefined) {
          errors.push("Please log inspection check result.");
        }
        break;

      // 4. INVENTORY PURCHASE
      case "ip-supplier":
        if (!data.supplierName) errors.push("Supplier name is required.");
        break;
      case "ip-items":
        if (!data.itemName) errors.push("Item name/code is required.");
        break;
      case "ip-qty":
        if (!data.qty || Number(data.qty) <= 0) errors.push("Quantity must be greater than 0.");
        break;
      case "ip-cost":
        if (!data.unitCost || Number(data.unitCost) <= 0) errors.push("Unit cost is required.");
        break;
      
      default:
        break;
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }, [currentStep, instance.data]);

  const goToNextStep = useCallback(() => {
    const validation = validateCurrentStep();
    if (!validation.isValid) return validation;

    setInstance((prev) => {
      const nextIdx = prev.currentStepIndex + 1;
      const nextInst = {
        ...prev,
        currentStepIndex: nextIdx >= steps.length ? prev.currentStepIndex : nextIdx,
        status: nextIdx >= steps.length ? "Completed" : ("Running" as WorkflowStatus),
      };
      workflowService.saveInstance(nextInst);
      return nextInst;
    });

    return { isValid: true, errors: [] };
  }, [validateCurrentStep, steps.length]);

  const goToPrevStep = useCallback(() => {
    setInstance((prev) => {
      const prevIdx = prev.currentStepIndex - 1;
      const nextInst = {
        ...prev,
        currentStepIndex: prevIdx < 0 ? 0 : prevIdx,
        status: "Running" as WorkflowStatus,
      };
      workflowService.saveInstance(nextInst);
      return nextInst;
    });
  }, []);

  const pauseWorkflow = useCallback(() => {
    setInstance((prev) => {
      const nextInst = {
        ...prev,
        status: "Paused" as WorkflowStatus,
      };
      workflowService.saveInstance(nextInst);
      return nextInst;
    });
    onExit();
  }, [onExit]);

  const completeWorkflow = useCallback((action: string, referenceId: string) => {
    // Add event to Universal Timeline
    workflowService.addTimelineEvent({
      user: instance.operator,
      workflowName: instance.name,
      action,
      referenceId,
    });

    // Remove active paused record from list
    workflowService.deleteInstance(instance.id);
    onExit();
  }, [instance, onExit]);

  const progressPercentage = useMemo(() => {
    if (steps.length === 0) return 0;
    return Math.round((instance.currentStepIndex / steps.length) * 100);
  }, [steps.length, instance.currentStepIndex]);

  return {
    instance,
    steps,
    currentStep,
    updateData,
    validateCurrentStep,
    goToNextStep,
    goToPrevStep,
    pauseWorkflow,
    completeWorkflow,
    progressPercentage,
  };
}

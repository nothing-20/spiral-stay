import React from "react";
import { CheckCircle2, AlertCircle, PlayCircle, Loader2 } from "lucide-react";
import { WorkflowStep } from "../../types/workflow";
import { Button } from "../ui/Button";

// 1. STEPPER COMPONENT
interface StepperProps {
  steps: WorkflowStep[];
  currentStepIndex: number;
}

export const Stepper: React.FC<StepperProps> = ({ steps, currentStepIndex }) => {
  return (
    <div className="space-y-4 select-none">
      {steps.map((step, idx) => {
        const isActive = idx === currentStepIndex;
        const isCompleted = idx < currentStepIndex;
        
        let circleBg = "bg-neutral-100 dark:bg-neutral-800 text-muted-foreground border-transparent";
        let titleColor = "text-muted-foreground";

        if (isActive) {
          circleBg = "bg-primary/10 border-primary text-primary border";
          titleColor = "text-foreground font-semibold";
        } else if (isCompleted) {
          circleBg = "bg-emerald-500 text-white border-transparent";
          titleColor = "text-foreground/80 font-medium";
        }

        return (
          <div key={step.id} className="flex items-start space-x-3.5 relative group">
            {/* Connecting Vertical Line */}
            {idx < steps.length - 1 && (
              <div className={`absolute left-[13px] top-[26px] bottom-[-22px] w-[2px] ${
                idx < currentStepIndex ? "bg-emerald-500" : "bg-border/60"
              }`} />
            )}

            {/* Step Index Circle */}
            <div className={`h-7.5 w-7.5 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold select-none transition-colors duration-200 ${circleBg}`}>
              {isCompleted ? <CheckCircle2 className="h-4.5 w-4.5" /> : <span>{idx + 1}</span>}
            </div>

            {/* Step Meta text */}
            <div className="pt-0.5 space-y-0.5 max-w-[200px]">
              <span className={`text-[12px] block transition-colors leading-none ${titleColor}`}>
                {step.title}
              </span>
              <span className="text-[10px] text-muted-foreground leading-normal block max-w-xs truncate md:max-w-none">
                {step.description}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// 2. PROGRESS TRACKER
interface ProgressTrackerProps {
  percentage: number;
}

export const ProgressTracker: React.FC<ProgressTrackerProps> = ({ percentage }) => {
  return (
    <div className="space-y-1.5 select-none w-full">
      <div className="flex justify-between items-center text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
        <span>Workflow Progress</span>
        <span>{percentage}%</span>
      </div>
      <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden border border-border/10">
        <div 
          className="h-full bg-emerald-500 rounded-full transition-all duration-300 ease-out" 
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

// 3. VALIDATION SUMMARY
interface ValidationSummaryProps {
  errors: string[];
}

export const ValidationSummary: React.FC<ValidationSummaryProps> = ({ errors }) => {
  if (errors.length === 0) return null;
  return (
    <div className="border border-rose-500/20 bg-rose-500/10 rounded-xl p-4 flex items-start space-x-3 text-xs select-none">
      <AlertCircle className="h-4.5 w-4.5 text-rose-500 shrink-0 mt-0.5" />
      <div className="space-y-1">
        <span className="font-bold text-rose-800 dark:text-rose-400 block">Step Verification Blocked</span>
        <ul className="list-disc pl-4 space-y-0.5 text-rose-700/90 dark:text-rose-300/80">
          {errors.map((err, i) => (
            <li key={i}>{err}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};

// 4. REVIEW SCREEN
interface ReviewScreenProps {
  title: string;
  data: Record<string, any>;
  labelsMap: Record<string, string>;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({ title, data, labelsMap }) => {
  return (
    <div className="space-y-3.5 select-none">
      <div className="border-b pb-2 mb-2">
        <h4 className="font-display font-semibold text-sm text-foreground">{title}</h4>
      </div>
      <div className="divide-y border border-border/60 rounded-xl overflow-hidden bg-neutral-50/15">
        {Object.entries(labelsMap).map(([key, label]) => {
          const rawValue = data[key];
          let displayVal = rawValue !== undefined && rawValue !== "" ? String(rawValue) : "-";
          if (rawValue === true) displayVal = "Verified Check";
          if (rawValue === false) displayVal = "Not Checked";

          return (
            <div key={key} className="flex justify-between items-center p-3 text-xs">
              <span className="text-muted-foreground">{label}</span>
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{displayVal}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// 5. CONFIRMATION SCREEN
interface ConfirmationScreenProps {
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onBack: () => void;
}

export const ConfirmationScreen: React.FC<ConfirmationScreenProps> = ({ message, confirmLabel, onConfirm, onBack }) => {
  return (
    <div className="border border-border/60 bg-card rounded-xl p-5 space-y-4 text-center select-none max-w-md mx-auto">
      <PlayCircle className="h-10 w-10 text-primary mx-auto opacity-80" />
      <div className="space-y-1">
        <h4 className="font-semibold text-sm text-foreground">Action Confirmation Required</h4>
        <p className="text-xs text-muted-foreground leading-relaxed">{message}</p>
      </div>
      <div className="flex justify-center space-x-2 pt-2">
        <Button variant="outline" size="sm" onClick={onBack}>Review Data</Button>
        <Button size="sm" onClick={onConfirm} className="shadow-sm">{confirmLabel}</Button>
      </div>
    </div>
  );
};

// 6. SUCCESS SCREEN
interface SuccessScreenProps {
  title: string;
  message: string;
  referenceId?: string;
  onClose: () => void;
}

export const SuccessScreen: React.FC<SuccessScreenProps> = ({ title, message, referenceId, onClose }) => {
  return (
    <div className="border border-emerald-500/10 bg-emerald-500/5 rounded-xl p-6 text-center space-y-4 select-none max-w-md mx-auto">
      <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
      <div className="space-y-1.5">
        <h3 className="font-display font-bold text-lg text-emerald-800 dark:text-emerald-400">{title}</h3>
        <p className="text-xs text-muted-foreground leading-relaxed">{message}</p>
      </div>
      {referenceId && (
        <div className="border border-emerald-500/20 bg-emerald-500/10 rounded-lg p-2 max-w-[200px] mx-auto text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300">
          REF ID: {referenceId}
        </div>
      )}
      <div className="pt-2">
        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white border-transparent" onClick={onClose}>
          Finalize & Exit
        </Button>
      </div>
    </div>
  );
};

// 7. FAILURE SCREEN
interface FailureScreenProps {
  title: string;
  message: string;
  onRetry: () => void;
}

export const FailureScreen: React.FC<FailureScreenProps> = ({ title, message, onRetry }) => {
  return (
    <div className="border border-rose-500/15 bg-rose-500/5 rounded-xl p-6 text-center space-y-4 select-none max-w-md mx-auto">
      <AlertCircle className="h-12 w-12 text-rose-500 mx-auto" />
      <div className="space-y-1.5">
        <h3 className="font-display font-bold text-lg text-rose-800 dark:text-rose-400">{title}</h3>
        <p className="text-xs text-muted-foreground leading-relaxed">{message}</p>
      </div>
      <div className="pt-2">
        <Button size="sm" variant="outline" className="border-rose-500/20 text-rose-700 hover:bg-rose-50" onClick={onRetry}>
          Try Again
        </Button>
      </div>
    </div>
  );
};

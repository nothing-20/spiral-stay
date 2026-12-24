import React, { useState, useEffect, useRef, createContext, useContext } from "react";
import { cn } from "../../utils/cn";

interface DropdownContextType {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

const DropdownContext = createContext<DropdownContextType | undefined>(undefined);

export function Dropdown({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <DropdownContext.Provider value={{ isOpen, setIsOpen }}>
      <div className="relative inline-block text-left" ref={containerRef}>
        {children}
      </div>
    </DropdownContext.Provider>
  );
}

export function DropdownTrigger({
  children,
  asChild,
}: {
  children: React.ReactElement<{ onClick?: (e: React.MouseEvent) => void }>;
  asChild?: boolean;
}) {
  const context = useContext(DropdownContext);
  if (!context) throw new Error("DropdownTrigger must be used inside Dropdown");
  const { isOpen, setIsOpen } = context;

  const triggerClick = () => setIsOpen(!isOpen);

  if (asChild) {
    return React.cloneElement(children, {
      onClick: (e: React.MouseEvent) => {
        if (children.props.onClick) children.props.onClick(e);
        triggerClick();
      },
    });
  }

  return (
    <div onClick={triggerClick} className="cursor-pointer">
      {children}
    </div>
  );
}

export function DropdownMenu({
  children,
  align = "right",
  className,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  const context = useContext(DropdownContext);
  if (!context) throw new Error("DropdownMenu must be used inside Dropdown");
  const { isOpen } = context;

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        "absolute z-50 mt-2 w-56 max-w-[calc(100vw-1rem)] origin-top-right rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg animate-fade-in focus:outline-none",
        align === "right" ? "right-0" : "left-0",
        className
      )}
    >
      {children}
    </div>
  );
}

export function DropdownItem({
  children,
  onClick,
  className,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
  disabled?: boolean;
}) {
  const context = useContext(DropdownContext);
  if (!context) throw new Error("DropdownItem must be used inside Dropdown");
  const { setIsOpen } = context;

  const handleClick = (e: React.MouseEvent) => {
    if (disabled) return;
    if (onClick) onClick(e);
    setIsOpen(false);
  };

  return (
    <button
      onClick={handleClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center rounded-md px-3 py-2 text-sm text-left transition-colors duration-150 select-none",
        disabled
          ? "pointer-events-none opacity-50"
          : "hover:bg-accent hover:text-accent-foreground cursor-pointer",
        className
      )}
    >
      {children}
    </button>
  );
}

export function DropdownSeparator() {
  return <div className="-mx-1 my-1 h-px bg-border/60" />;
}

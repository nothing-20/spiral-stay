import React from "react";
import { PropertyManagement } from "./PropertyManagement";

/**
 * Legacy route /dashboard/owner/twin renders the unified Property workspace directly on Floorplan Blueprint.
 */
export const DigitalTwin: React.FC = () => {
  return <PropertyManagement defaultSection="blueprint" />;
};

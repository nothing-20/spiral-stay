import React, { useState, useEffect, useMemo } from "react";
import { eventBus } from "../services/eventBus";
import { useToast } from "../hooks/useToast";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { Sheet, SheetHeader, SheetTitle, SheetDescription } from "../components/ui/Sheet";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { 
  Terminal, 
  Search, 
  Plus, 
  Play,
  Clock, 
  Activity, 
  AlertOctagon, 
  Cpu, 
  User, 
  FileJson,
  XCircle,
  CheckCircle2,
  SlidersHorizontal
} from "lucide-react";
import { HostelEvent, HostelEventType } from "../types/event";

export const EventConsole: React.FC = () => {
  const toast = useToast();

  const [history, setHistory] = useState<HostelEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Publish Dialog Form
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [pubType, setPubType] = useState<HostelEventType>("StudentAdmitted");
  const [pubSummary, setPubSummary] = useState("");
  const [pubEntityId, setPubEntityId] = useState("");
  const [pubUser, setPubUser] = useState("System Administrator");
  const [pubModule, setPubModule] = useState("operations");
  const [pubPayload, setPubPayload] = useState('{\n  "demo": true,\n  "notes": "Simulated event payload"\n}');

  const loadHistory = () => {
    setHistory(eventBus.getEventHistory());
  };

  useEffect(() => {
    loadHistory();
    // Add custom listener for live updates
    const handleEventUpdate = () => {
      loadHistory();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  // Compute stats
  const stats = useMemo(() => {
    const total = history.length;
    const successes = history.filter(h => h.status === "Success").length;
    const failures = history.filter(h => h.status === "Failed").length;
    
    return {
      total,
      successes,
      failures,
    };
  }, [history]);

  // Filter history list
  const filteredHistory = useMemo(() => {
    return history.filter((h) => {
      if (filterType && h.eventType !== filterType) return false;
      if (filterStatus && h.status !== filterStatus) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSummary = h.payloadSummary.toLowerCase().includes(query);
        const matchesType = h.eventType.toLowerCase().includes(query);
        const matchesEntity = h.entityId.toLowerCase().includes(query);
        const matchesUser = h.user.toLowerCase().includes(query);

        if (!matchesSummary && !matchesType && !matchesEntity && !matchesUser) return false;
      }
      return true;
    });
  }, [history, searchQuery, filterType, filterStatus]);

  // Trigger publish
  const handlePublish = async () => {
    if (!pubSummary || !pubEntityId) {
      toast.warning("Summary and Entity ID are required.");
      return;
    }
    let parsedPayload = {};
    try {
      parsedPayload = JSON.parse(pubPayload);
    } catch (e) {
      toast.error("Invalid JSON formatted payload text.");
      return;
    }

    try {
      await eventBus.publish({
        eventType: pubType,
        user: pubUser,
        module: pubModule,
        entityId: pubEntityId,
        payloadSummary: pubSummary,
        payload: parsedPayload,
      });
      toast.success(`Event '${pubType}' published successfully.`);
      setIsPublishOpen(false);
      // reset form
      setPubSummary("");
      setPubEntityId("");
      setPubPayload('{\n  "demo": true,\n  "notes": "Simulated event payload"\n}');
      loadHistory();
    } catch (err) {
      toast.error("Failed to publish event onto system bus.");
    }
  };

  const selectedEvent = history.find(h => h.id === selectedEventId);

  // Available event types list for select options
  const eventTypes: HostelEventType[] = [
    "StudentAdmitted", "StudentArchived", "StudentTransferred",
    "RoomCreated", "BedOccupied", "BedReleased",
    "RentGenerated", "RentCollected", "ExpenseRecorded",
    "InventoryPurchased", "InventoryLowStock", "ComplaintCreated",
    "ComplaintResolved", "MaintenanceRequested", "MaintenanceCompleted",
    "VisitorCheckedIn", "VisitorCheckedOut"
  ];

  return (
    <div className="space-y-8 select-none">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            Enterprise Event Ledger
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            System audit registry logging decoupled pub-sub messages and state transition triggers.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button size="sm" className="space-x-1.5 shadow-sm font-semibold" onClick={() => setIsPublishOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Simulate Event</span>
          </Button>
        </div>
      </div>

      {/* KPI Stats widgets */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-3 select-none">
        <StatCardWidget title="Total Events Logged" value={stats.total} description="Pub-Sub logs saved in repository" icon={Terminal} />
        <StatCardWidget title="Successful Actions" value={stats.successes} description="Dispatched to listeners successfully" icon={CheckCircle2} />
        <StatCardWidget title="Failed Callbacks" value={stats.failures} description="Callbacks reporting execution errors" icon={XCircle} />
      </div>

      {/* Search & Filters */}
      <Card className="border-border/60">
        <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4 select-none">
          <div className="flex items-center space-x-2 w-full md:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                placeholder="Search event type, summary, ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs"
              />
            </div>
            {/* Clear filters Button */}
            {(filterType || filterStatus || searchQuery) && (
              <button 
                onClick={() => {
                  setFilterType("");
                  setFilterStatus("");
                  setSearchQuery("");
                }}
                className="text-[11px] text-primary font-bold hover:underline shrink-0 px-2"
              >
                Clear Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 text-xs select-none w-full md:w-auto justify-end">
            {/* Type selector */}
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded border border-border bg-background px-2.5 py-1"
            >
              <option value="">All Event Types</option>
              {eventTypes.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            {/* Status selector */}
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded border border-border bg-background px-2.5 py-1"
            >
              <option value="">All Statuses</option>
              <option value="Success">Success</option>
              <option value="Failed">Failed</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Events Table List */}
      <Card className="border-border/60 p-0 overflow-hidden">
        {filteredHistory.length === 0 ? (
          <EmptyState title="No Events Dispatched" description="Try publishing a mock event to verify integrations." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event Type</TableHead>
                <TableHead>Summary Description</TableHead>
                <TableHead>Timestamp</TableHead>
                <TableHead>Triggered By</TableHead>
                <TableHead>Entity ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredHistory.map((evt) => {
                // event colors
                let typeColor = "bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border-border";
                if (evt.eventType.includes("Admitted") || evt.eventType.includes("Occupied") || evt.eventType.includes("Collected") || evt.eventType.includes("Resolved")) {
                  typeColor = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400 border-emerald-500/20";
                } else if (evt.eventType.includes("Archived") || evt.eventType.includes("Released") || evt.eventType.includes("LowStock")) {
                  typeColor = "bg-amber-500/10 text-amber-500 border-amber-500/20";
                }

                return (
                  <TableRow 
                    key={evt.id} 
                    className="hover:bg-neutral-50/50 cursor-pointer"
                    onClick={() => setSelectedEventId(evt.id)}
                  >
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border font-mono ${typeColor}`}>
                        {evt.eventType}
                      </span>
                    </TableCell>
                    
                    <TableCell className="font-semibold max-w-xs truncate">{evt.payloadSummary}</TableCell>
                    
                    <TableCell className="text-muted-foreground font-mono text-[10px]">
                      {new Date(evt.timestamp).toLocaleString()}
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex items-center space-x-1">
                        <User className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className="font-medium text-muted-foreground text-[10px]">{evt.user}</span>
                      </div>
                    </TableCell>
                    
                    <TableCell className="font-mono text-muted-foreground">{evt.entityId}</TableCell>
                    
                    <TableCell>
                      <span className={`font-bold text-[10px] ${
                        evt.status === "Success" ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {evt.status}
                      </span>
                    </TableCell>

                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedEventId(evt.id)}>
                        <FileJson className="h-4.5 w-4.5 text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Sheet: JSON Payload Inspector Sidebar */}
      <Sheet isOpen={!!selectedEventId} onClose={() => setSelectedEventId(null)} size="md">
        {selectedEvent && (
          <div className="flex flex-col h-full overflow-hidden select-none text-xs">
            <SheetHeader className="pb-3 border-b">
              <div className="flex items-center space-x-1 text-[9px] text-muted-foreground mb-1">
                <span>{selectedEvent.id}</span>
                <span>•</span>
                <span>{selectedEvent.module.toUpperCase()} MODULE</span>
              </div>
              <SheetTitle className="text-lg font-display font-semibold text-neutral-900 dark:text-white">
                JSON Event Payload
              </SheetTitle>
              <p className="text-[11px] text-muted-foreground">{selectedEvent.payloadSummary}</p>
            </SheetHeader>

            <div className="flex-1 py-4 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <Label className="text-[10px] tracking-wider font-bold">Log Headers</Label>
                <div className="divide-y border border-border/60 rounded-xl overflow-hidden bg-neutral-50/15">
                  <div className="flex justify-between p-2.5"><span className="text-muted-foreground">Dispatched Time</span><span className="font-mono font-medium">{new Date(selectedEvent.timestamp).toLocaleString()}</span></div>
                  <div className="flex justify-between p-2.5"><span className="text-muted-foreground">Dispatched By</span><span className="font-medium">{selectedEvent.user}</span></div>
                  <div className="flex justify-between p-2.5"><span className="text-muted-foreground">Reference Target ID</span><span className="font-mono font-medium">{selectedEvent.entityId}</span></div>
                  <div className="flex justify-between p-2.5"><span className="text-muted-foreground">Callback Status</span><span className="font-bold text-emerald-600">{selectedEvent.status}</span></div>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] tracking-wider font-bold">Payload Data Segment</Label>
                <pre className="p-4 border rounded-xl bg-neutral-950 text-emerald-400 font-mono text-[10px] overflow-x-auto leading-relaxed max-w-full">
                  {JSON.stringify(selectedEvent.payload, null, 2)}
                </pre>
              </div>
            </div>

            <DialogFooter className="border-t pt-3 mt-4">
              <Button size="sm" onClick={() => setSelectedEventId(null)}>Close Inspector</Button>
            </DialogFooter>
          </div>
        )}
      </Sheet>

      {/* Dialog: Event Publisher Simulator */}
      <Dialog isOpen={isPublishOpen} onClose={() => setIsPublishOpen(false)}>
        <DialogHeader>
          <DialogTitle>Simulate Event Publisher</DialogTitle>
          <DialogDescription>Manually push a domain event onto the Enterprise Event Bus.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pub-type">Event Type</Label>
              <select 
                id="pub-type" 
                value={pubType} 
                onChange={(e) => setPubType(e.target.value as HostelEventType)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {eventTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pub-entId">Reference Target ID</Label>
              <Input id="pub-entId" placeholder="BD-102-A / TXN-9401" value={pubEntityId} onChange={(e) => setPubEntityId(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pub-sum">Payload Summary Message</Label>
            <Input id="pub-sum" placeholder="Bed released by check-out checker." value={pubSummary} onChange={(e) => setPubSummary(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pub-usr">User / Actor</Label>
              <Input id="pub-usr" value={pubUser} onChange={(e) => setPubUser(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pub-mod">Source Module</Label>
              <Input id="pub-mod" value={pubModule} onChange={(e) => setPubModule(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pub-pay">JSON Payload Dictionary</Label>
            <textarea 
              id="pub-pay" 
              className="flex min-h-[90px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={pubPayload} 
              onChange={(e) => setPubPayload(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsPublishOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handlePublish} className="space-x-1.5 shadow-sm">
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Publish Dispatch</span>
          </Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};

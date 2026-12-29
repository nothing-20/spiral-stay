import React, { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { organisationService } from "../services/organisationService";
import { supportService } from "../services/supportService";
import { tenantSupportService } from "../services/tenantSupportService";
import { storageService } from "../services/storageService";
import { useToast } from "../hooks/useToast";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { HelpCircle, MessageSquare, Paperclip, Send } from "lucide-react";
import {
  SupportTicketAttachment,
  SupportTicketCategory,
  SupportTicketPriority,
} from "../types/saas";

const buildTempTicketKey = () => `TKT-${Date.now()}`;

export const SupportConsole: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const activeOrg = organisationService.getActiveOrganisation(user);
  const hostelId = user?.hostelId || "H-101";

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<SupportTicketCategory>("Technical Issue");
  const [priority, setPriority] = useState<SupportTicketPriority>("Medium");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedTicketId, setSelectedTicketId] = useState<string>("");
  const [replyText, setReplyText] = useState("");
  const [deskMode, setDeskMode] = useState<"org" | "resident">("org");
  const [selectedTenantTicketId, setSelectedTenantTicketId] = useState<string>("");
  const [tenantReplyText, setTenantReplyText] = useState("");

  useEffect(() => {
    const reload = () => setTick((t) => t + 1);
    window.addEventListener("hostelos_saas_updated", reload);
    window.addEventListener("hostelos_tenant_support_updated", reload);
    return () => {
      window.removeEventListener("hostelos_saas_updated", reload);
      window.removeEventListener("hostelos_tenant_support_updated", reload);
    };
  }, []);

  void tick;
  const tickets = supportService
    .getOrganisationTickets(activeOrg.id, user?.role)
    .filter((t) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        t.subject.toLowerCase().includes(q) ||
        t.ticketNumber.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0] || null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      let attachments: SupportTicketAttachment[] | undefined;
      if (file) {
        const meta = await storageService.uploadSupportAttachment(
          hostelId,
          buildTempTicketKey(),
          file
        );
        attachments = [meta];
      }
      const created = await supportService.createTicket({
        organisationId: activeOrg.id,
        organisationName: activeOrg.name,
        hostelId,
        createdByUid: user.uid,
        createdByName: user.displayName || user.email,
        createdByEmail: user.email,
        category,
        priority,
        subject,
        description,
        attachments,
      });
      setSubject("");
      setDescription("");
      setFile(null);
      setSelectedTicketId(created.id);
      setTick((t) => t + 1);
      toast.success(`Support ticket ${created.ticketNumber} created.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to submit ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !user) return;
    try {
      await supportService.addMessage({
        ticketId: activeTicket.id,
        organisationId: activeOrg.id,
        senderUid: user.uid,
        senderName: user.displayName || user.email,
        senderRole: user.role,
        body: replyText,
        isInternalNote: false,
      });
      setReplyText("");
      setTick((t) => t + 1);
      toast.success("Reply added.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send reply.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-primary" />
            <span>Support &amp; Resident Helpdesk</span>
          </h1>
          <p className="text-xs text-muted-foreground">
            Scoped strictly to {activeOrg.name} ({activeOrg.id}). Switch between resident support queries and platform tickets.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-muted p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setDeskMode("org")}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${deskMode === "org" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}
          >
            Organization Desk ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setDeskMode("resident")}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${deskMode === "resident" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}
          >
            Resident Helpdesk ({tenantSupportService.getTickets().length})
          </button>
        </div>
      </div>

      {deskMode === "resident" && (() => {
        const resTickets = tenantSupportService.getTickets();
        const activeRes = resTickets.find((t) => t.id === selectedTenantTicketId) || resTickets[0] || null;
        return (
          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-sm font-bold">
                Resident Helpdesk Conversations ({resTickets.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {resTickets.length === 0 ? (
                  <p className="text-muted-foreground py-4">No resident support tickets submitted yet.</p>
                ) : (
                  resTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTenantTicketId(t.id)}
                      className={`w-full text-left p-3 rounded-xl border ${
                        activeRes?.id === t.id ? "border-primary bg-primary/5" : "border-border bg-muted/20"
                      }`}
                    >
                      <div className="flex justify-between font-semibold">
                        <span className="text-primary font-mono">{t.ticketNumber} · {t.studentName}</span>
                        <span>{t.status}</span>
                      </div>
                      <div className="font-semibold mt-1">{t.subject}</div>
                      <div className="text-[11px] text-muted-foreground">{t.category} · {t.priority}</div>
                    </button>
                  ))
                )}
              </div>
              <div className="border border-border rounded-xl p-3 space-y-3 min-h-[280px] flex flex-col justify-between">
                {!activeRes ? (
                  <div className="text-center text-muted-foreground py-8">Select a resident ticket to respond.</div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
                        <div>
                          <div className="font-bold text-sm">{activeRes.subject}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {activeRes.studentName} · {activeRes.category} · Status: {activeRes.status}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              void tenantSupportService
                                .replyToTicket({
                                  ticketId: activeRes.id,
                                  senderUid: user?.uid || "ops",
                                  senderName: user?.displayName || "Property Management",
                                  senderRole: "staff",
                                  body: "Marked as Resolved by property management.",
                                  nextStatus: "Resolved",
                                })
                                .then(() => {
                                  setTick((t) => t + 1);
                                  toast.success("Resident ticket resolved.");
                                })
                            }
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {activeRes.messages.map((m) => (
                          <div key={m.id} className="p-2 rounded bg-muted/40 border border-border/50">
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span className="font-semibold text-foreground">{m.senderName} ({m.senderRole})</span>
                              <span>{m.createdAt.slice(0, 16).replace("T", " ")}</span>
                            </div>
                            <p className="mt-0.5">{m.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!tenantReplyText.trim()) return;
                        void tenantSupportService
                          .replyToTicket({
                            ticketId: activeRes.id,
                            senderUid: user?.uid || "ops",
                            senderName: user?.displayName || "Property Management",
                            senderRole: "staff",
                            body: tenantReplyText,
                            nextStatus: "Awaiting Resident",
                          })
                          .then(() => {
                            setTenantReplyText("");
                            setTick((t) => t + 1);
                            toast.success("Reply sent to resident.");
                          });
                      }}
                      className="flex gap-1.5 pt-2 border-t border-border"
                    >
                      <Input
                        value={tenantReplyText}
                        onChange={(e) => setTenantReplyText(e.target.value)}
                        placeholder="Reply to resident..."
                        className="h-8 text-xs flex-1"
                      />
                      <Button type="submit" size="sm" className="h-8 px-3">
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {deskMode === "org" && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Create New Ticket */}
        <Card className="border-border/70">
          <CardHeader className="py-3 px-4 border-b border-border/40">
            <CardTitle className="text-sm font-bold">Open New Ticket</CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-3 text-xs">
              <div>
                <Label className="mb-1 block">Category</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                  className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                >
                  <option value="Technical Issue">Technical Issue</option>
                  <option value="Billing & Subscription">Billing & Subscription</option>
                  <option value="Data & Migration">Data & Migration</option>
                  <option value="Account & RBAC">Account & RBAC</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <Label className="mb-1 block">Priority</Label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                  className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div>
                <Label className="mb-1 block">Subject *</Label>
                <Input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of the issue"
                  className="h-9"
                />
              </div>
              <div>
                <Label className="mb-1 block">Details *</Label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Include property name, steps, or invoice reference..."
                  className="w-full p-2.5 rounded-xl border border-border bg-background text-xs"
                />
              </div>
              <div>
                <Label className="mb-1 block">Attachment (Optional, max 10MB)</Label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="w-full text-[11px]"
                />
              </div>
              <Button type="submit" size="sm" disabled={submitting} className="w-full h-9 font-bold">
                {submitting ? "Submitting..." : "Submit Support Ticket"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Org Ticket History + Thread */}
        <Card className="lg:col-span-2 border-border/70">
          <CardHeader className="py-3 px-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-sm font-bold">
              Ticket History ({tickets.length})
            </CardTitle>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket number or subject..."
              className="h-8 sm:w-64 text-xs"
            />
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {tickets.length === 0 ? (
                <p className="text-muted-foreground py-4">No support tickets found for your organization.</p>
              ) : (
                tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      activeTicket?.id === t.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-muted/20 hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-primary">{t.ticketNumber}</span>
                      <span className="px-2 py-0.5 rounded-full bg-muted font-semibold text-[10px]">
                        {t.status}
                      </span>
                    </div>
                    <div className="font-semibold mt-1 line-clamp-1">{t.subject}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {t.category} · {t.priority}
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="border border-border rounded-xl p-3 flex flex-col justify-between min-h-[280px]">
              {!activeTicket ? (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground py-8">
                  <MessageSquare className="h-6 w-6 mb-2 opacity-50" />
                  <span>Select a ticket to inspect replies</span>
                </div>
              ) : (
                <div className="space-y-3 flex-1 flex flex-col">
                  <div className="border-b border-border pb-2">
                    <div className="font-bold text-sm">{activeTicket.subject}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {activeTicket.ticketNumber} · Status: {activeTicket.status}
                      {activeTicket.assignedAdminName ? ` · Assigned: ${activeTicket.assignedAdminName}` : ""}
                    </div>
                    {activeTicket.attachments && activeTicket.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {activeTicket.attachments.map((att) => (
                          <span
                            key={att.fileName}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted text-[10px]"
                          >
                            <Paperclip className="h-3 w-3" /> {att.fileName} ({att.fileSize})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto flex-1 pr-1">
                    {activeTicket.messages.map((m) => (
                      <div key={m.id} className="p-2.5 rounded-lg bg-muted/40 border border-border/50">
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{m.senderName}</span>
                          <span>{m.createdAt.slice(0, 16).replace("T", " ")}</span>
                        </div>
                        <p className="mt-1">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={(e) => void handleReply(e)} className="flex gap-1.5 pt-2 border-t border-border">
                    <Input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="h-8 text-xs flex-1"
                    />
                    <Button type="submit" size="sm" className="h-8 px-3">
                      <Send className="h-3.5 w-3.5" />
                    </Button>
                  </form>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      )}
    </div>
  );
};

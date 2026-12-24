import React, { useEffect, useState } from "react";
import { notificationService } from "../services/notificationService";
import { useAuth } from "../hooks/useAuth";
import { usePermission } from "../hooks/usePermission";
import { useToast } from "../hooks/useToast";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { InAppNotification, PropertyAnnouncement } from "../types/operations";
import { Bell, Megaphone, CheckCheck, Pin, Trash2 } from "lucide-react";

export const AnnouncementsConsole: React.FC = () => {
  const { user } = useAuth();
  const { hasPermission } = usePermission();
  const toast = useToast();
  const uid = user?.uid || "local-user";
  const actorName = user?.displayName || user?.email || "Operator";
  const canPublish = hasPermission("write:operations");

  const [notifications, setNotifications] = useState<InAppNotification[]>(() =>
    notificationService.getNotifications(user?.role, uid)
  );
  const [announcements, setAnnouncements] = useState<PropertyAnnouncement[]>(() =>
    notificationService.getAnnouncements()
  );

  // Announcement form
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<PropertyAnnouncement["priority"]>("Normal");
  const [audience, setAudience] = useState<PropertyAnnouncement["targetAudience"]>("all");
  const [pinned, setPinned] = useState(false);

  const reload = React.useCallback(() => {
    setNotifications(notificationService.getNotifications(user?.role, uid));
    setAnnouncements(notificationService.getAnnouncements());
  }, [user?.role, uid]);

  useEffect(() => {
    window.addEventListener("hostelos_notifications_updated", reload);
    window.addEventListener("hostelos_cloud_synced", reload);
    return () => {
      window.removeEventListener("hostelos_notifications_updated", reload);
      window.removeEventListener("hostelos_cloud_synced", reload);
    };
  }, [reload]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await notificationService.publishAnnouncement({
        title,
        body,
        priority,
        targetAudience: audience,
        pinned,
        publishedBy: actorName,
      });
      toast.success("Announcement published to property feed.");
      setTitle("");
      setBody("");
      setPinned(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed publishing announcement.");
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
            Notifications & Announcements
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Property-wide notices, role-targeted alerts, and notification history.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            notificationService.markAllRead(uid);
            reload();
          }}
        >
          <CheckCheck className="h-4 w-4 mr-1.5" /> Mark All Read
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          {canPublish && (
            <Card className="p-4 space-y-3">
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-primary" /> Publish Property Announcement
              </h2>
              <form onSubmit={handlePublish} className="space-y-3">
                <div>
                  <Label htmlFor="ann-title">Title</Label>
                  <Input
                    id="ann-title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Weekend Menu Upgrade / Maintenance Window"
                  />
                </div>
                <div>
                  <Label htmlFor="ann-body">Message</Label>
                  <Input
                    id="ann-body"
                    required
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Share full timing or instructions..."
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="ann-pri">Priority</Label>
                    <select
                      id="ann-pri"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as PropertyAnnouncement["priority"])}
                      className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      <option value="Normal">Normal</option>
                      <option value="Important">Important</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="ann-aud">Target Audience</Label>
                    <select
                      id="ann-aud"
                      value={audience}
                      onChange={(e) => setAudience(e.target.value as PropertyAnnouncement["targetAudience"])}
                      className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      <option value="all">All Staff & Tenants</option>
                      <option value="tenants">Tenants Only</option>
                      <option value="staff">Staff Only</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                  <span>Pin notice to top</span>
                </label>
                <Button type="submit" size="sm" className="w-full min-h-10">
                  Publish Announcement
                </Button>
              </form>
            </Card>
          )}

          <Card className="p-4 space-y-3">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Pin className="h-4 w-4 text-amber-600" /> Active Announcements ({announcements.length})
            </h2>
            {announcements.map((a) => (
              <div key={a.id} className="p-3 rounded-xl border border-border/60 bg-muted/30 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">
                    {a.pinned ? "📌 " : ""}
                    {a.title}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold uppercase text-[10px]">
                      {a.targetAudience}
                    </span>
                    {hasPermission("manage:system") && (
                      <button
                        type="button"
                        onClick={() => void notificationService.deleteAnnouncement(a.id).then(reload)}
                        className="text-destructive hover:opacity-80"
                        title="Delete announcement"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-muted-foreground">{a.body}</p>
                <div className="text-[11px] text-muted-foreground">
                  {a.publishedBy} • {new Date(a.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </Card>
        </div>

        <Card className="p-4 space-y-3">
          <h2 className="font-semibold text-sm flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Operational Notification Feed ({notifications.length})
          </h2>
          {notifications.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">No notifications for your role yet.</p>
          ) : (
            <div className="space-y-2 md:max-h-[540px] md:overflow-y-auto">
              {notifications.map((n) => {
                const isRead = n.readByUids.includes(uid);
                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      notificationService.markRead(n.id, uid);
                      reload();
                    }}
                    className={`p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                      isRead ? "border-border/50 bg-card" : "border-primary/40 bg-primary/5"
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{n.title}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {isRead ? "Read" : "Unread"} • {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-1">{n.message}</p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

import { useEffect, useState } from "react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useTranslation } from "react-i18next";
import { CalendarClock, Clock, ExternalLink, Loader2, Pencil, Phone, Plus, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearBookingSaveError,
  fetchBookingAppointments,
  fetchBookingCalendars,
  saveBookingCalendar,
  updateBookingAppointmentStatus,
} from "@/store/slices/bookingSlice";
import { formatBookingWhen, weekdayLabel } from "@/lib/bookingTime";
import { cn } from "@/lib/utils";
import type { BookingAppointmentStatus, BookingCalendar, BookingCalendarHour } from "@shared/api";

const NO_HOST = "none";
const STATUSES: BookingAppointmentStatus[] = ["booked", "completed", "no_show", "cancelled"];

/**
 * Booking calendars: weekly hours for 1:1 calls. Attach one to an event page
 * (event settings → "Booking calendar") and visitors pick a free time there.
 */
export function BookingCalendarsPanel() {
  const { t, i18n } = useTranslation();
  const langEs = i18n.language?.startsWith("es") ?? false;
  const dispatch = useAppDispatch();
  const { calendars, calendarsLoading, calendarsError, appointments, appointmentsLoading, appointmentSavingId } =
    useAppSelector((s) => s.booking);
  const [editing, setEditing] = useState<BookingCalendar | "new" | null>(null);

  useEffect(() => {
    void dispatch(fetchBookingCalendars());
    void dispatch(fetchBookingAppointments({ upcoming: true }));
  }, [dispatch]);

  return (
    <section className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-4" data-testid="booking-calendars-panel">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
          <CalendarClock className="w-4 h-4 text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-foreground">{t("booking.admin.title")}</h2>
          <p className="text-xs text-muted-foreground">{t("booking.admin.description")}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setEditing("new")} data-testid="booking-calendar-new">
          <Plus className="w-4 h-4 mr-1.5" />
          {t("booking.admin.new")}
        </Button>
      </div>

      {calendarsError && (
        <p className="text-sm text-destructive" role="alert">
          {calendarsError}
        </p>
      )}

      {calendarsLoading && calendars.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t("booking.admin.loading")}
        </div>
      ) : calendars.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("booking.admin.empty")}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {calendars.map((c) => (
            <div
              key={c.id}
              className={cn(
                "rounded-xl border border-border p-3 space-y-2 transition-shadow hover:shadow-sm",
                !c.is_active && "opacity-60",
              )}
              data-testid={`booking-calendar-${c.id}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("booking.admin.summary", { minutes: c.duration_minutes, count: c.upcoming_count })}
                    {!c.is_active && ` · ${t("booking.admin.off")}`}
                  </p>
                </div>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing(c)} aria-label={t("booking.admin.edit")}>
                  <Pencil className="w-4 h-4" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {c.hours.length === 0 ? (
                  <span className="text-xs text-destructive">{t("booking.admin.noHours")}</span>
                ) : (
                  c.hours.map((h, i) => (
                    <span key={i} className="text-[11px] rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">
                      {weekdayLabel(h.weekday, langEs)} {h.start_time}–{h.end_time}
                    </span>
                  ))
                )}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {c.host_name || t("booking.admin.noHost")}
                </span>
                {c.event_pages.length === 0 ? (
                  <span>{t("booking.admin.notOnPages")}</span>
                ) : (
                  c.event_pages.map((p) => (
                    <a key={p.id} href={p.public_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      <ExternalLink className="w-3 h-3" />
                      {p.public_url}
                    </a>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("booking.admin.upcoming")}</h3>
        {appointmentsLoading && appointments.length === 0 ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        ) : appointments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("booking.admin.noAppointments")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border" data-testid="booking-appointments">
            {appointments.map((a) => (
              <li key={a.id} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {a.first_name} {a.last_name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{a.preferred_language.toUpperCase()}</span>
                  </p>
                  <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatBookingWhen(a.starts_at, langEs)}
                    </span>
                    <a href={`tel:${a.phone}`} className="inline-flex items-center gap-1 hover:text-foreground">
                      <Phone className="w-3 h-3" />
                      {a.phone}
                    </a>
                    <span>{a.calendar_name}{a.company_name ? ` · ${a.company_name}` : ""}</span>
                  </p>
                  {a.notes && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{a.notes}</p>}
                </div>
                <Select
                  value={a.status}
                  disabled={appointmentSavingId === a.id}
                  onValueChange={(v) => void dispatch(updateBookingAppointmentStatus({ id: a.id, status: v as BookingAppointmentStatus }))}
                >
                  <SelectTrigger className="h-8 w-full sm:w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`booking.status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <BookingCalendarDialog
          calendar={editing === "new" ? null : editing}
          onClose={() => {
            setEditing(null);
            dispatch(clearBookingSaveError());
          }}
        />
      )}
    </section>
  );
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function BookingCalendarDialog({ calendar, onClose }: { calendar: BookingCalendar | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const langEs = i18n.language?.startsWith("es") ?? false;
  const dispatch = useAppDispatch();
  const { hosts, saving, saveError } = useAppSelector((s) => s.booking);

  const schema = Yup.object({
    name: Yup.string().trim().required(t("common.required")),
    title_en: Yup.string().trim().required(t("common.required")),
    title_es: Yup.string().trim().required(t("common.required")),
    duration_minutes: Yup.number().integer().min(5).max(480).required(t("common.required")),
    buffer_minutes: Yup.number().integer().min(0).max(240),
    min_notice_hours: Yup.number().integer().min(0).max(720),
    max_days_ahead: Yup.number().integer().min(1).max(120),
    hours: Yup.array()
      .of(
        Yup.object({
          weekday: Yup.number().min(0).max(6),
          start_time: Yup.string().matches(TIME_RE, t("booking.admin.timeFormat")),
          end_time: Yup.string()
            .matches(TIME_RE, t("booking.admin.timeFormat"))
            .test("after", t("booking.admin.endAfterStart"), function (v) {
              return !v || !this.parent.start_time || v > this.parent.start_time;
            }),
        }),
      )
      .min(1, t("booking.admin.needHours")),
  });

  const form = useFormik({
    initialValues: {
      name: calendar?.name ?? "",
      title_en: calendar?.title_en ?? "",
      title_es: calendar?.title_es ?? "",
      duration_minutes: calendar?.duration_minutes ?? 30,
      buffer_minutes: calendar?.buffer_minutes ?? 0,
      min_notice_hours: calendar?.min_notice_hours ?? 2,
      max_days_ahead: calendar?.max_days_ahead ?? 30,
      host_admin_id: calendar?.host_admin_id ?? null,
      location_en: calendar?.location_en ?? "",
      location_es: calendar?.location_es ?? "",
      is_active: calendar?.is_active ?? true,
      hours: (calendar?.hours ?? [{ weekday: 1, start_time: "10:00", end_time: "14:00" }]) as BookingCalendarHour[],
    },
    validationSchema: schema,
    onSubmit: async (v) => {
      const res = await dispatch(
        saveBookingCalendar({
          id: calendar?.id ?? null,
          body: {
            ...v,
            duration_minutes: Number(v.duration_minutes),
            buffer_minutes: Number(v.buffer_minutes),
            min_notice_hours: Number(v.min_notice_hours),
            max_days_ahead: Number(v.max_days_ahead),
            location_en: v.location_en || null,
            location_es: v.location_es || null,
          },
        }),
      );
      if (saveBookingCalendar.fulfilled.match(res)) onClose();
    },
  });

  const hoursError = typeof form.errors.hours === "string" ? form.errors.hours : null;
  const setHour = (i: number, patch: Partial<BookingCalendarHour>) =>
    form.setFieldValue(
      "hours",
      form.values.hours.map((h, j) => (j === i ? { ...h, ...patch } : h)),
    );

  const num = (name: "duration_minutes" | "buffer_minutes" | "min_notice_hours" | "max_days_ahead") => (
    <div className="space-y-1">
      <Label htmlFor={`bc-${name}`} className="text-xs">
        {t(`booking.admin.fields.${name}`)}
      </Label>
      <Input id={`bc-${name}`} type="number" inputMode="numeric" {...form.getFieldProps(name)} />
      {form.touched[name] && form.errors[name] && <p className="text-xs text-destructive">{String(form.errors[name])}</p>}
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{calendar ? t("booking.admin.editTitle") : t("booking.admin.newTitle")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit} className="space-y-4" data-testid="booking-calendar-form">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["name", "title_en", "title_es"] as const).map((f) => (
              <div key={f} className="space-y-1">
                <Label htmlFor={`bc-${f}`} className="text-xs">
                  {t(`booking.admin.fields.${f}`)}
                </Label>
                <Input id={`bc-${f}`} {...form.getFieldProps(f)} />
                {form.touched[f] && form.errors[f] && <p className="text-xs text-destructive">{form.errors[f]}</p>}
              </div>
            ))}
          </div>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {num("duration_minutes")}
            {num("buffer_minutes")}
            {num("min_notice_hours")}
            {num("max_days_ahead")}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("booking.admin.fields.host")}</Label>
              <Select
                value={form.values.host_admin_id ? String(form.values.host_admin_id) : NO_HOST}
                onValueChange={(v) => form.setFieldValue("host_admin_id", v === NO_HOST ? null : Number(v))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_HOST}>{t("booking.admin.noHost")}</SelectItem>
                  {hosts.map((h) => (
                    <SelectItem key={h.id} value={String(h.id)}>
                      {h.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="bc-loc-en" className="text-xs">
                {t("booking.admin.fields.location_en")}
              </Label>
              <Input id="bc-loc-en" placeholder={t("booking.admin.locationPlaceholder")} {...form.getFieldProps("location_en")} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bc-loc-es" className="text-xs">
                {t("booking.admin.fields.location_es")}
              </Label>
              <Input id="bc-loc-es" {...form.getFieldProps("location_es")} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("booking.admin.fields.hours")}</Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => form.setFieldValue("hours", [...form.values.hours, { weekday: 1, start_time: "10:00", end_time: "14:00" }])}
              >
                <Plus className="w-4 h-4 mr-1" />
                {t("booking.admin.addHours")}
              </Button>
            </div>
            {form.values.hours.map((h, i) => {
              const rowErr = Array.isArray(form.errors.hours) ? (form.errors.hours[i] as any) : null;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2" data-testid={`booking-hours-${i}`}>
                  <Select value={String(h.weekday)} onValueChange={(v) => setHour(i, { weekday: Number(v) })}>
                    <SelectTrigger className="w-28 h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {weekdayLabel(d, langEs)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input type="time" className="w-32 h-9" value={h.start_time} onChange={(e) => setHour(i, { start_time: e.target.value })} aria-label={t("booking.admin.from")} />
                  <span className="text-xs text-muted-foreground">–</span>
                  <Input type="time" className="w-32 h-9" value={h.end_time} onChange={(e) => setHour(i, { end_time: e.target.value })} aria-label={t("booking.admin.to")} />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9"
                    onClick={() => form.setFieldValue("hours", form.values.hours.filter((_, j) => j !== i))}
                    aria-label={t("booking.admin.removeHours")}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                  {rowErr && <p className="w-full text-xs text-destructive">{rowErr.end_time || rowErr.start_time}</p>}
                </div>
              );
            })}
            {hoursError && <p className="text-xs text-destructive">{hoursError}</p>}
            <p className="text-xs text-muted-foreground">{t("booking.admin.hoursHint")}</p>
          </div>

          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <Switch checked={form.values.is_active} onCheckedChange={(v) => form.setFieldValue("is_active", v)} />
            {t("booking.admin.fields.is_active")}
          </label>

          {saveError && (
            <p className="text-sm text-destructive" role="alert">
              {saveError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={saving} data-testid="booking-calendar-save">
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {t("booking.admin.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

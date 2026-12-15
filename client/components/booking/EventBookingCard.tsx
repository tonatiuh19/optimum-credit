import { useEffect, useMemo, useState } from "react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarCheck2, CalendarClock, Clock, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { bookPublicAppointment, clearPublicBooking, fetchPublicBookingSlots } from "@/store/slices/bookingSlice";
import { formatBookingDay, formatBookingTime, formatBookingWhen } from "@/lib/bookingTime";
import { cn } from "@/lib/utils";
import type { PublicBookingCalendar } from "@shared/api";

/**
 * "Book a call" card on an event page: day chips → free times → short form →
 * confirmation. Times are Pacific (the calendar's time zone) and labeled so.
 */
export function EventBookingCard({ calendar, companySlug }: { calendar: PublicBookingCalendar; companySlug: string }) {
  const { t, i18n } = useTranslation();
  const langEs = i18n.language?.startsWith("es") ?? false;
  const dispatch = useAppDispatch();
  const { publicSlots, publicSlotsLoading, publicSlotsError, publicBooking, publicBookError, publicBookResult } =
    useAppSelector((s) => s.booking);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);

  useEffect(() => {
    dispatch(clearPublicBooking());
    void dispatch(fetchPublicBookingSlots(calendar.id));
  }, [dispatch, calendar.id]);

  const days = useMemo(
    () => (publicSlots?.calendar.id === calendar.id ? publicSlots.days : []),
    [publicSlots, calendar.id],
  );

  // Keep a valid day selected (first available by default, or after a refresh).
  useEffect(() => {
    if (!days.length) return setDay(null);
    if (!day || !days.some((d) => d.date === day)) setDay(days[0].date);
  }, [days, day]);

  // A refresh after "slot taken" drops the chosen time.
  useEffect(() => {
    if (slot && !days.some((d) => d.slots.includes(slot))) setSlot(null);
  }, [days, slot]);

  const title = langEs ? calendar.title_es : calendar.title_en;
  const location = (langEs ? calendar.location_es || calendar.location_en : calendar.location_en) || "";

  const form = useFormik({
    initialValues: { first_name: "", last_name: "", email: "", phone: "", notes: "" },
    validationSchema: Yup.object({
      first_name: Yup.string().trim().required(t("common.required")),
      last_name: Yup.string().trim().required(t("common.required")),
      email: Yup.string().trim().email(t("booking.public.invalidEmail")).required(t("common.required")),
      phone: Yup.string()
        .trim()
        .test("digits", t("booking.public.invalidPhone"), (v) => (v || "").replace(/\D/g, "").length >= 10)
        .required(t("common.required")),
      notes: Yup.string().max(1000),
    }),
    onSubmit: (v) => {
      if (!slot) return;
      void dispatch(
        bookPublicAppointment({
          calendarId: calendar.id,
          body: { ...v, company_slug: companySlug, starts_at: slot, preferred_language: langEs ? "es" : "en" },
        }),
      );
    },
  });

  const selectedDay = days.find((d) => d.date === day);

  return (
    <section
      className="rounded-xl border border-border bg-card/90 p-4 sm:p-6 space-y-4 shadow-sm backdrop-blur-sm animate-fade-up"
      data-testid="event-booking-card"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
          <CalendarClock className="w-5 h-5 text-accent" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {t("booking.public.minutes", { count: calendar.duration_minutes })}
            </span>
            {location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {location}
              </span>
            )}
            <span>{t("booking.public.pacific")}</span>
          </p>
        </div>
      </div>

      {publicBookResult ? (
        <div className="rounded-lg border border-accent/30 bg-accent/[0.05] p-4 flex items-start gap-3" data-testid="event-booking-done">
          <CalendarCheck2 className="w-6 h-6 text-accent shrink-0" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">{t("booking.public.doneTitle")}</p>
            <p className="text-sm text-foreground">{formatBookingWhen(publicBookResult.starts_at, langEs)} ({t("booking.public.pacificShort")})</p>
            <p className="text-xs text-muted-foreground">
              {publicBookResult.email_sent ? t("booking.public.doneEmail") : t("booking.public.doneNoEmail")}
            </p>
          </div>
        </div>
      ) : publicSlotsLoading && !days.length ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : publicSlotsError ? (
        <p className="text-sm text-destructive">{publicSlotsError}</p>
      ) : !days.length ? (
        <p className="text-sm text-muted-foreground">{t("booking.public.noTimes")}</p>
      ) : !slot ? (
        <>
          {publicBookError && (
            <p className="text-sm text-destructive" role="alert">
              {publicBookError}
            </p>
          )}
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x" role="tablist" aria-label={t("booking.public.pickDay")}>
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                role="tab"
                aria-selected={d.date === day}
                onClick={() => setDay(d.date)}
                className={cn(
                  "snap-start shrink-0 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                  d.date === day
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:border-primary/50",
                )}
              >
                {formatBookingDay(d.date, langEs)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" data-testid="event-booking-slots">
            {selectedDay?.slots.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSlot(s)}
                className="rounded-lg border border-border bg-background px-2 py-2 text-sm font-medium text-foreground transition-all hover:border-accent hover:bg-accent/5 active:scale-95"
              >
                {formatBookingTime(s, langEs)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <form onSubmit={form.handleSubmit} className="space-y-3" data-testid="event-booking-form">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary px-3 py-2">
            <span className="text-sm font-semibold text-foreground">
              {formatBookingWhen(slot, langEs)} ({t("booking.public.pacificShort")})
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSlot(null)}>
              <ArrowLeft className="w-4 h-4 mr-1" />
              {t("booking.public.change")}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["first_name", "last_name", "email", "phone"] as const).map((f) => (
              <div key={f} className="space-y-1">
                <Label htmlFor={`bk-${f}`} className="text-xs">
                  {t(`booking.public.fields.${f}`)}
                </Label>
                <Input
                  id={`bk-${f}`}
                  type={f === "email" ? "email" : f === "phone" ? "tel" : "text"}
                  autoComplete={f === "first_name" ? "given-name" : f === "last_name" ? "family-name" : f === "email" ? "email" : "tel"}
                  {...form.getFieldProps(f)}
                />
                {form.touched[f] && form.errors[f] && <p className="text-xs text-destructive">{form.errors[f]}</p>}
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="bk-notes" className="text-xs">
              {t("booking.public.fields.notes")}
            </Label>
            <Textarea id="bk-notes" rows={2} {...form.getFieldProps("notes")} />
          </div>
          {publicBookError && (
            <p className="text-sm text-destructive" role="alert">
              {publicBookError}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={publicBooking} data-testid="event-booking-submit">
            {publicBooking && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {t("booking.public.confirm")}
          </Button>
        </form>
      )}
    </section>
  );
}

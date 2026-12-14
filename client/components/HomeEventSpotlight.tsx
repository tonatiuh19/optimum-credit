import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchHomeEventSpotlight } from "@/store/slices/eventMarketingSlice";
import { formatSessionWhen } from "@/lib/eventSessionWhen";

const DISMISS_KEY = "ofg_home_event_spotlight_dismissed";

/**
 * The tent QR encodes plain ofgllc.com, so a scan can't be told apart from a
 * normal visit. When staff attach an event to the homepage QR, visitors see
 * it first (register or continue to the site) instead of a hard redirect.
 */
export default function HomeEventSpotlight() {
  const { t, i18n } = useTranslation();
  const langEs = i18n.language?.startsWith("es") ?? false;
  const dispatch = useAppDispatch();
  const spotlight = useAppSelector((s) => s.eventMarketing.homeSpotlight);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void dispatch(fetchHomeEventSpotlight());
  }, [dispatch]);

  useEffect(() => {
    if (!spotlight) return;
    let dismissed: string | null = null;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY);
    } catch {
      /* storage blocked */
    }
    if (dismissed !== spotlight.url) setOpen(true);
  }, [spotlight]);

  if (!spotlight) return null;

  const close = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, spotlight.url);
    } catch {
      /* storage blocked */
    }
    setOpen(false);
  };
  const title = (langEs ? spotlight.title_es : spotlight.title_en) || spotlight.title_en;
  const location = langEs ? spotlight.location_es : spotlight.location_en;

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent className="max-w-md overflow-hidden p-0" data-testid="home-event-spotlight">
        <div className="bg-gradient-to-br from-primary/15 via-primary/5 to-accent/10 px-6 pt-6 pb-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            <Sparkles className="w-3 h-3" />
            {t("eventMarketing.spotlight.badge")}
          </span>
          <DialogHeader className="mt-3 text-left">
            <DialogTitle className="text-xl leading-tight">{title}</DialogTitle>
            <DialogDescription>{spotlight.company_name}</DialogDescription>
          </DialogHeader>
        </div>
        <div className="px-6 py-4 space-y-2 text-sm text-foreground">
          <p className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-primary shrink-0" />
            {formatSessionWhen(spotlight.starts_at, langEs)}
          </p>
          {location && (
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>{location}</span>
            </p>
          )}
        </div>
        <DialogFooter className="px-6 pb-6 flex-col-reverse sm:flex-row gap-2">
          <Button variant="ghost" onClick={close} data-testid="home-event-spotlight-dismiss">
            {t("eventMarketing.spotlight.continue")}
          </Button>
          <Button asChild data-testid="home-event-spotlight-register">
            <Link to={spotlight.url}>{t("eventMarketing.spotlight.register")}</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

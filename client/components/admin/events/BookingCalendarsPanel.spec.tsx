import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { BookingAppointment, BookingCalendar } from "@shared/api";

const apiGet = vi.fn();
const apiPut = vi.fn();
const apiPatch = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      get: (...a: unknown[]) => apiGet(...a),
      put: (...a: unknown[]) => apiPut(...a),
      patch: (...a: unknown[]) => apiPatch(...a),
    },
  };
});

const { store } = await import("@/store");
const { saveBookingCalendar, updateBookingAppointmentStatus } = await import("@/store/slices/bookingSlice");
const { BookingCalendarsPanel } = await import("@/components/admin/events/BookingCalendarsPanel");

const cal: BookingCalendar = {
  id: 4,
  name: "Social media calls",
  title_en: "Free credit call",
  title_es: "Llamada gratis",
  duration_minutes: 30,
  buffer_minutes: 10,
  min_notice_hours: 2,
  max_days_ahead: 30,
  host_admin_id: 90001,
  host_name: "Cesar Gomez",
  location_en: "Phone call",
  location_es: "Llamada",
  is_active: true,
  upcoming_count: 1,
  hours: [{ weekday: 2, start_time: "10:00", end_time: "14:00" }],
  event_pages: [{ id: 8799926, slug: "social", name: "Free Credit Analysis - Social Media", public_url: "/e/social" }],
};
const appt: BookingAppointment = {
  id: 11,
  calendar_id: 4,
  calendar_name: "Social media calls",
  company_id: 8799926,
  company_name: "Free Credit Analysis - Social Media",
  client_id: null,
  starts_at: "2026-12-15T10:30:00",
  ends_at: "2026-12-15T11:00:00",
  first_name: "Ana",
  last_name: "Lopez",
  email: "ana@example.test",
  phone: "9095550100",
  preferred_language: "es",
  notes: null,
  status: "booked",
  created_at: "",
};

beforeEach(() => {
  apiGet.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      url === "/admin/booking-calendars"
        ? { data: { calendars: [cal], hosts: [{ id: 90001, name: "Cesar Gomez" }] } }
        : { data: { appointments: [appt] } },
    ),
  );
  apiPut.mockReset();
  apiPatch.mockReset();
});

describe("BookingCalendarsPanel", () => {
  it("shows calendars (hours, host, pages) and upcoming calls", async () => {
    renderWithProviders(
      <Provider store={store}>
        <BookingCalendarsPanel />
      </Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("booking-calendar-4")).toBeTruthy());
    expect(screen.getByText("Social media calls")).toBeTruthy();
    expect(screen.getByText("Cesar Gomez")).toBeTruthy();
    expect(screen.getByText("/e/social")).toBeTruthy();
    expect(screen.getByText(/10:00–14:00/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("booking-appointments").textContent).toContain("Ana Lopez"));
    expect(screen.getByTestId("booking-appointments").textContent).toContain("9095550100");
    expect(apiGet).toHaveBeenCalledWith("/admin/booking-appointments", { params: { calendar_id: undefined, upcoming: 1 } });
  });

  it("saves with PUT and marks a call completed with PATCH", async () => {
    apiPut.mockResolvedValue({ data: { calendar: { ...cal, duration_minutes: 45 } } });
    await store.dispatch(saveBookingCalendar({ id: 4, body: { duration_minutes: 45 } }));
    expect(apiPut).toHaveBeenCalledWith("/admin/booking-calendars/4", { duration_minutes: 45 });
    expect(store.getState().booking.calendars.find((c) => c.id === 4)?.duration_minutes).toBe(45);

    apiPatch.mockResolvedValue({ data: { appointment: { ...appt, status: "completed" } } });
    await store.dispatch(updateBookingAppointmentStatus({ id: 11, status: "completed" }));
    expect(apiPatch).toHaveBeenCalledWith("/admin/booking-appointments/11", { status: "completed" });
    expect(store.getState().booking.appointments.find((a) => a.id === 11)?.status).toBe("completed");
  });
});

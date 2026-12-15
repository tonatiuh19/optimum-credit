import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios from "axios";
import api, { formatAxiosError } from "@/lib/api";
import type {
  BookingAppointment,
  BookingAppointmentStatus,
  BookingAppointmentsResponse,
  BookingCalendar,
  BookingCalendarSaveRequest,
  BookingCalendarsResponse,
  PublicBookingRequest,
  PublicBookingResponse,
  PublicBookingSlotsResponse,
} from "@shared/api";

/** Public endpoints (no auth) — never attach an admin/client Bearer token. */
const publicApi = axios.create({ baseURL: "/api" });

interface BookingState {
  // Admin
  calendars: BookingCalendar[];
  hosts: BookingCalendarsResponse["hosts"];
  calendarsLoading: boolean;
  calendarsError: string | null;
  saving: boolean;
  saveError: string | null;
  appointments: BookingAppointment[];
  appointmentsLoading: boolean;
  appointmentsError: string | null;
  appointmentSavingId: number | null;

  // Public (event page)
  publicSlots: PublicBookingSlotsResponse | null;
  publicSlotsLoading: boolean;
  publicSlotsError: string | null;
  publicBooking: boolean;
  publicBookError: string | null;
  publicBookResult: PublicBookingResponse | null;
}

const initialState: BookingState = {
  calendars: [],
  hosts: [],
  calendarsLoading: false,
  calendarsError: null,
  saving: false,
  saveError: null,
  appointments: [],
  appointmentsLoading: false,
  appointmentsError: null,
  appointmentSavingId: null,
  publicSlots: null,
  publicSlotsLoading: false,
  publicSlotsError: null,
  publicBooking: false,
  publicBookError: null,
  publicBookResult: null,
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export const fetchBookingCalendars = createAsyncThunk(
  "booking/fetchCalendars",
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await api.get<BookingCalendarsResponse>("/admin/booking-calendars");
      return data;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not load booking calendars."));
    }
  },
);

export const saveBookingCalendar = createAsyncThunk(
  "booking/saveCalendar",
  async (args: { id: number | null; body: BookingCalendarSaveRequest }, { rejectWithValue }) => {
    try {
      const { data } = args.id
        ? await api.put<{ calendar: BookingCalendar }>(`/admin/booking-calendars/${args.id}`, args.body)
        : await api.post<{ calendar: BookingCalendar }>("/admin/booking-calendars", args.body);
      return data.calendar;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not save the booking calendar."));
    }
  },
);

export const fetchBookingAppointments = createAsyncThunk(
  "booking/fetchAppointments",
  async (args: { calendarId?: number; upcoming?: boolean } | undefined, { rejectWithValue }) => {
    try {
      const { data } = await api.get<BookingAppointmentsResponse>("/admin/booking-appointments", {
        params: {
          calendar_id: args?.calendarId || undefined,
          upcoming: args?.upcoming === false ? undefined : 1,
        },
      });
      return data.appointments;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not load appointments."));
    }
  },
);

export const updateBookingAppointmentStatus = createAsyncThunk(
  "booking/updateAppointmentStatus",
  async (args: { id: number; status: BookingAppointmentStatus }, { rejectWithValue }) => {
    try {
      const { data } = await api.patch<{ appointment: BookingAppointment }>(
        `/admin/booking-appointments/${args.id}`,
        { status: args.status },
      );
      return data.appointment;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not update the appointment."));
    }
  },
);

// ─── Public ───────────────────────────────────────────────────────────────────

export const fetchPublicBookingSlots = createAsyncThunk(
  "booking/fetchPublicSlots",
  async (calendarId: number, { rejectWithValue }) => {
    try {
      const { data } = await publicApi.get<PublicBookingSlotsResponse>(`/public/booking/${calendarId}/slots`);
      return data;
    } catch (err) {
      return rejectWithValue(formatAxiosError(err, "Could not load available times."));
    }
  },
);

export const bookPublicAppointment = createAsyncThunk(
  "booking/bookPublic",
  async (args: { calendarId: number; body: PublicBookingRequest }, { rejectWithValue, dispatch }) => {
    try {
      const { data } = await publicApi.post<PublicBookingResponse>(`/public/booking/${args.calendarId}/book`, args.body);
      return data;
    } catch (err) {
      // Slot taken by someone else: refresh the times so the visitor can pick again.
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        dispatch(fetchPublicBookingSlots(args.calendarId));
      }
      return rejectWithValue(formatAxiosError(err, "We couldn't book that time. Please try again."));
    }
  },
);

const bookingSlice = createSlice({
  name: "booking",
  initialState,
  reducers: {
    clearPublicBooking(state) {
      state.publicBookResult = null;
      state.publicBookError = null;
    },
    clearBookingSaveError(state) {
      state.saveError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchBookingCalendars.pending, (state) => {
        state.calendarsLoading = true;
        state.calendarsError = null;
      })
      .addCase(fetchBookingCalendars.fulfilled, (state, action) => {
        state.calendarsLoading = false;
        state.calendars = action.payload.calendars;
        state.hosts = action.payload.hosts;
      })
      .addCase(fetchBookingCalendars.rejected, (state, action) => {
        state.calendarsLoading = false;
        state.calendarsError = (action.payload as string) || action.error.message || "Failed to load";
      })
      .addCase(saveBookingCalendar.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(saveBookingCalendar.fulfilled, (state, action) => {
        state.saving = false;
        const i = state.calendars.findIndex((c) => c.id === action.payload.id);
        if (i >= 0) state.calendars[i] = action.payload;
        else state.calendars.push(action.payload);
      })
      .addCase(saveBookingCalendar.rejected, (state, action) => {
        state.saving = false;
        state.saveError = (action.payload as string) || action.error.message || "Failed to save";
      })
      .addCase(fetchBookingAppointments.pending, (state) => {
        state.appointmentsLoading = true;
        state.appointmentsError = null;
      })
      .addCase(fetchBookingAppointments.fulfilled, (state, action) => {
        state.appointmentsLoading = false;
        state.appointments = action.payload;
      })
      .addCase(fetchBookingAppointments.rejected, (state, action) => {
        state.appointmentsLoading = false;
        state.appointmentsError = (action.payload as string) || action.error.message || "Failed to load";
      })
      .addCase(updateBookingAppointmentStatus.pending, (state, action) => {
        state.appointmentSavingId = action.meta.arg.id;
      })
      .addCase(updateBookingAppointmentStatus.fulfilled, (state, action) => {
        state.appointmentSavingId = null;
        const i = state.appointments.findIndex((a) => a.id === action.payload.id);
        if (i >= 0) state.appointments[i] = action.payload;
      })
      .addCase(updateBookingAppointmentStatus.rejected, (state, action) => {
        state.appointmentSavingId = null;
        state.appointmentsError = (action.payload as string) || action.error.message || "Failed to save";
      })
      .addCase(fetchPublicBookingSlots.pending, (state) => {
        state.publicSlotsLoading = true;
        state.publicSlotsError = null;
      })
      .addCase(fetchPublicBookingSlots.fulfilled, (state, action) => {
        state.publicSlotsLoading = false;
        state.publicSlots = action.payload;
      })
      .addCase(fetchPublicBookingSlots.rejected, (state, action) => {
        state.publicSlotsLoading = false;
        state.publicSlotsError = (action.payload as string) || action.error.message || "Failed to load";
      })
      .addCase(bookPublicAppointment.pending, (state) => {
        state.publicBooking = true;
        state.publicBookError = null;
      })
      .addCase(bookPublicAppointment.fulfilled, (state, action) => {
        state.publicBooking = false;
        state.publicBookResult = action.payload;
      })
      .addCase(bookPublicAppointment.rejected, (state, action) => {
        state.publicBooking = false;
        state.publicBookError = (action.payload as string) || action.error.message || "Failed to book";
      });
  },
});

export const { clearPublicBooking, clearBookingSaveError } = bookingSlice.actions;
export default bookingSlice.reducer;

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api from "@/lib/api";
import type { ReportExtensionToken, ReportExtensionTokenCreated } from "@shared/api";

/** Profile → Chrome extension: browsers connected to "Send report to OFG". */
interface ReportExtensionState {
  tokens: ReportExtensionToken[];
  loading: boolean;
  connecting: boolean;
  error: string | null;
}

const initialState: ReportExtensionState = { tokens: [], loading: false, connecting: false, error: null };
const errMsg = (e: any, fallback: string) => String(e?.response?.data?.error || e?.message || fallback);

export const fetchReportExtensionTokens = createAsyncThunk<ReportExtensionToken[], void, { rejectValue: string }>(
  "reportExtension/fetch",
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await api.get<{ tokens: ReportExtensionToken[] }>("/admin/report-extension/tokens");
      return data.tokens;
    } catch (e: any) {
      return rejectWithValue(errMsg(e, "Could not load connected browsers"));
    }
  },
);

/** Returns the raw token once — the component hands it to the extension and never stores it. */
export const createReportExtensionToken = createAsyncThunk<ReportExtensionTokenCreated, { label: string }, { rejectValue: string }>(
  "reportExtension/create",
  async ({ label }, { rejectWithValue, dispatch }) => {
    try {
      const { data } = await api.post<ReportExtensionTokenCreated>("/admin/report-extension/tokens", { label });
      void dispatch(fetchReportExtensionTokens());
      return data;
    } catch (e: any) {
      return rejectWithValue(errMsg(e, "Could not connect the extension"));
    }
  },
);

export const revokeReportExtensionToken = createAsyncThunk<number, number, { rejectValue: string }>(
  "reportExtension/revoke",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/admin/report-extension/tokens/${id}`);
      return id;
    } catch (e: any) {
      return rejectWithValue(errMsg(e, "Could not disconnect"));
    }
  },
);

const reportExtensionSlice = createSlice({
  name: "reportExtension",
  initialState,
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchReportExtensionTokens.pending, (s) => {
      s.loading = true;
      s.error = null;
    })
      .addCase(fetchReportExtensionTokens.fulfilled, (s, a) => {
        s.loading = false;
        s.tokens = a.payload;
      })
      .addCase(fetchReportExtensionTokens.rejected, (s, a) => {
        s.loading = false;
        s.error = a.payload ?? "Error";
      })
      .addCase(createReportExtensionToken.pending, (s) => {
        s.connecting = true;
        s.error = null;
      })
      .addCase(createReportExtensionToken.fulfilled, (s) => {
        s.connecting = false;
      })
      .addCase(createReportExtensionToken.rejected, (s, a) => {
        s.connecting = false;
        s.error = a.payload ?? "Error";
      })
      .addCase(revokeReportExtensionToken.fulfilled, (s, a) => {
        s.tokens = s.tokens.filter((t) => t.id !== a.payload);
      })
      .addCase(revokeReportExtensionToken.rejected, (s, a) => {
        s.error = a.payload ?? "Error";
      });
  },
});

export default reportExtensionSlice.reducer;

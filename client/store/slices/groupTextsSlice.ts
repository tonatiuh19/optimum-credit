import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api, { formatAxiosError } from "@/lib/api";
import type {
  CreateGroupTextRequest,
  GroupMemberCheck,
  GroupMemberCheckResponse,
  GroupTextDetail,
  GroupTextingLine,
  GroupTextsListResponse,
  GroupTextSummary,
} from "@shared/api";

interface GroupTextsState {
  groups: GroupTextSummary[];
  lines: GroupTextingLine[];
  /** True once the list (and the admin's usable lines) loaded at least once. */
  linesLoaded: boolean;
  /** Pre-checks of people picked for a new group, keyed by E.164. */
  memberChecks: Record<string, GroupMemberCheck>;
  listLoading: boolean;
  listError: string | null;
  statusFilter: "open" | "closed";
  search: string;
  activeId: number | null;
  detail: GroupTextDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  sending: boolean;
  sendError: string | null;
  creating: boolean;
  createError: string | null;
  memberSaving: boolean;
  memberError: string | null;
  /** Super admin: every OFG line with its group-texting state. */
  adminLines: GroupTextingLine[];
  adminLinesLoading: boolean;
  lineSavingId: number | null;
  lineError: string | null;
}

const initialState: GroupTextsState = {
  groups: [],
  lines: [],
  linesLoaded: false,
  memberChecks: {},
  listLoading: false,
  listError: null,
  statusFilter: "open",
  search: "",
  activeId: null,
  detail: null,
  detailLoading: false,
  detailError: null,
  sending: false,
  sendError: null,
  creating: false,
  createError: null,
  memberSaving: false,
  memberError: null,
  adminLines: [],
  adminLinesLoading: false,
  lineSavingId: null,
  lineError: null,
};

type RootLike = { groupTexts: GroupTextsState };

export const fetchGroupTexts = createAsyncThunk<GroupTextsListResponse, void, { rejectValue: string }>(
  "groupTexts/fetchList",
  async (_, { getState, rejectWithValue }) => {
    const { statusFilter, search } = (getState() as RootLike).groupTexts;
    try {
      const { data } = await api.get<GroupTextsListResponse>("/admin/group-texts", {
        params: { status: statusFilter, search: search.trim() || undefined },
      });
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const fetchGroupText = createAsyncThunk<GroupTextDetail, { id: number; silent?: boolean }, { rejectValue: string }>(
  "groupTexts/fetchOne",
  async ({ id }, { rejectWithValue }) => {
    try {
      const { data } = await api.get<GroupTextDetail>(`/admin/group-texts/${id}`);
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const createGroupText = createAsyncThunk<GroupTextDetail, CreateGroupTextRequest, { rejectValue: string }>(
  "groupTexts/create",
  async (body, { rejectWithValue }) => {
    try {
      const { data } = await api.post<GroupTextDetail>("/admin/group-texts", body);
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

/** Flags people before a group is created (STOP / not a US mobile / one of our lines). */
export const checkGroupMembers = createAsyncThunk<GroupMemberCheck[], string[], { rejectValue: string }>(
  "groupTexts/checkMembers",
  async (phones, { rejectWithValue }) => {
    try {
      const { data } = await api.post<GroupMemberCheckResponse>("/admin/group-texts/check-members", { phones });
      return data.members;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const sendGroupText = createAsyncThunk<void, { id: number; body: string }, { rejectValue: string }>(
  "groupTexts/send",
  async ({ id, body }, { dispatch, rejectWithValue }) => {
    try {
      await api.post(`/admin/group-texts/${id}/messages`, { body });
      await dispatch(fetchGroupText({ id, silent: true }));
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const addGroupMember = createAsyncThunk<GroupTextDetail, { id: number; phone: string }, { rejectValue: string }>(
  "groupTexts/addMember",
  async ({ id, phone }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<GroupTextDetail>(`/admin/group-texts/${id}/members`, { phone });
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const removeGroupMember = createAsyncThunk<GroupTextDetail, { id: number; memberId: number }, { rejectValue: string }>(
  "groupTexts/removeMember",
  async ({ id, memberId }, { rejectWithValue }) => {
    try {
      const { data } = await api.delete<GroupTextDetail>(`/admin/group-texts/${id}/members/${memberId}`);
      return data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const updateGroupText = createAsyncThunk<
  GroupTextDetail,
  { id: number; status?: "open" | "closed"; name?: string },
  { rejectValue: string }
>("groupTexts/update", async ({ id, ...body }, { rejectWithValue }) => {
  try {
    const { data } = await api.patch<GroupTextDetail>(`/admin/group-texts/${id}`, body);
    return data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Something went wrong"));
  }
});

export const fetchGroupTextingLines = createAsyncThunk<GroupTextingLine[], void, { rejectValue: string }>(
  "groupTexts/fetchLines",
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await api.get<{ lines: GroupTextingLine[] }>("/admin/group-texts/lines");
      return data.lines;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

export const setGroupTextingLine = createAsyncThunk<GroupTextingLine[], { id: number; enabled: boolean }, { rejectValue: string }>(
  "groupTexts/setLine",
  async ({ id, enabled }, { dispatch, rejectWithValue }) => {
    try {
      const { data } = await api.patch<{ lines: GroupTextingLine[] }>(`/admin/group-texts/lines/${id}`, { enabled });
      void dispatch(fetchGroupTexts());
      return data.lines;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Something went wrong"));
    }
  },
);

const applyDetail = (state: GroupTextsState, d: GroupTextDetail) => {
  state.detail = d;
  state.activeId = d.group.id;
  const i = state.groups.findIndex((g) => g.id === d.group.id);
  if (i >= 0) state.groups[i] = d.group;
  else state.groups.unshift(d.group);
};

const groupTextsSlice = createSlice({
  name: "groupTexts",
  initialState,
  reducers: {
    setGroupTextsStatusFilter(state, a: { payload: "open" | "closed" }) {
      state.statusFilter = a.payload;
    },
    setGroupTextsSearch(state, a: { payload: string }) {
      state.search = a.payload;
    },
    closeGroupText(state) {
      state.activeId = null;
      state.detail = null;
      state.sendError = null;
      state.memberError = null;
    },
    clearGroupTextErrors(state) {
      state.createError = null;
      state.sendError = null;
      state.memberError = null;
      state.lineError = null;
    },
  },
  extraReducers: (b) => {
    b.addCase(fetchGroupTexts.pending, (s) => {
      s.listLoading = true;
      s.listError = null;
    })
      .addCase(fetchGroupTexts.fulfilled, (s, a) => {
        s.listLoading = false;
        s.groups = a.payload.groups;
        s.lines = a.payload.lines;
        s.linesLoaded = true;
      })
      .addCase(checkGroupMembers.fulfilled, (s, a) => {
        for (const m of a.payload) if (m.e164) s.memberChecks[m.e164] = m;
      })
      .addCase(fetchGroupTexts.rejected, (s, a) => {
        s.listLoading = false;
        s.listError = a.payload ?? "Error";
      })
      .addCase(fetchGroupText.pending, (s, a) => {
        if (s.activeId !== a.meta.arg.id) {
          // Switching groups: errors belong to the previous thread.
          s.sendError = null;
          s.memberError = null;
        }
        if (!a.meta.arg.silent) {
          s.detailLoading = true;
          s.detail = s.detail?.group.id === a.meta.arg.id ? s.detail : null;
        }
        s.activeId = a.meta.arg.id;
        s.detailError = null;
      })
      .addCase(fetchGroupText.fulfilled, (s, a) => {
        s.detailLoading = false;
        if (s.activeId !== a.payload.group.id) return;
        applyDetail(s, a.payload);
        const g = s.groups.find((x) => x.id === a.payload.group.id);
        if (g) g.unread_count = 0;
      })
      .addCase(fetchGroupText.rejected, (s, a) => {
        s.detailLoading = false;
        s.detailError = a.payload ?? "Error";
      })
      .addCase(createGroupText.pending, (s) => {
        s.creating = true;
        s.createError = null;
      })
      .addCase(createGroupText.fulfilled, (s, a) => {
        s.creating = false;
        s.sendError = null;
        s.memberError = null;
        applyDetail(s, a.payload);
      })
      .addCase(createGroupText.rejected, (s, a) => {
        s.creating = false;
        s.createError = a.payload ?? "Error";
      })
      .addCase(sendGroupText.pending, (s) => {
        s.sending = true;
        s.sendError = null;
      })
      .addCase(sendGroupText.fulfilled, (s) => {
        s.sending = false;
      })
      .addCase(sendGroupText.rejected, (s, a) => {
        s.sending = false;
        s.sendError = a.payload ?? "Error";
      });
    for (const t of [addGroupMember, removeGroupMember, updateGroupText] as const) {
      b.addCase(t.pending, (s) => {
        s.memberSaving = true;
        s.memberError = null;
      })
        .addCase(t.fulfilled, (s, a) => {
          s.memberSaving = false;
          applyDetail(s, a.payload);
        })
        .addCase(t.rejected, (s, a) => {
          s.memberSaving = false;
          s.memberError = (a.payload as string | undefined) ?? "Error";
        });
    }
    b.addCase(fetchGroupTextingLines.pending, (s) => {
      s.adminLinesLoading = true;
    })
      .addCase(fetchGroupTextingLines.fulfilled, (s, a) => {
        s.adminLinesLoading = false;
        s.adminLines = a.payload;
      })
      .addCase(fetchGroupTextingLines.rejected, (s, a) => {
        s.adminLinesLoading = false;
        s.lineError = a.payload ?? "Error";
      })
      .addCase(setGroupTextingLine.pending, (s, a) => {
        s.lineSavingId = a.meta.arg.id;
        s.lineError = null;
      })
      .addCase(setGroupTextingLine.fulfilled, (s, a) => {
        s.lineSavingId = null;
        s.adminLines = a.payload.filter((l) => /^\+1\d{10}$/.test(l.e164));
      })
      .addCase(setGroupTextingLine.rejected, (s, a) => {
        s.lineSavingId = null;
        s.lineError = a.payload ?? "Error";
      });
  },
});

export const { setGroupTextsStatusFilter, setGroupTextsSearch, closeGroupText, clearGroupTextErrors } = groupTextsSlice.actions;
export default groupTextsSlice.reducer;

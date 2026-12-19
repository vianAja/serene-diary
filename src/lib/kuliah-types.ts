export type CourseItemKind =
  | "material"
  | "assignment"
  | "uts"
  | "uas"
  | "vicon"
  | "quiz"
  | "cbt";

export type CourseScheduleInfo = {
  day?: string;
  time?: string;
  raw?: string;
};

export type CourseSessionInfo = {
  session: number;
  title?: string;
  status?: string;
  date?: string; // YYYY-MM-DD
};

export type CourseViconInfo = {
  id: string;
  session: number;
  title: string;
  date?: string; // YYYY-MM-DD or ISO
  url?: string;
  kind?: "vicon" | "quiz" | "cbt";
  done?: boolean;
};

export type RawEdlinkCourseItem = {
  id: string;
  kind: CourseItemKind;
  session: number;
  title: string;
  postTitle?: string;
  deadline?: string;
  deadlineIso?: string;
  url: string;
  done: boolean;
};

export type RawEdlinkCourse = {
  classId: string;
  name: string;
  classCode: string;
  semester: number;
  lecturer: string;
  url: string;
  items: RawEdlinkCourseItem[];
  schedule?: CourseScheduleInfo;
  sessions?: CourseSessionInfo[];
  vicons?: CourseViconInfo[];
};

export type EdlinkStatusSnapshot = {
  version: number;
  updatedAt: string;
  updatedAtMs: number;
  semester: number;
  semesterLabel: string;
  academicPeriod: string;
  currentSession: number;
  availableSessions: number[];
  courses: RawEdlinkCourse[];
  errors?: unknown[];
};

export type PersistedKuliahItem = {
  id: string;
  classId: string;
  courseName: string;
  classCode: string;
  lecturer: string;
  kind: CourseItemKind;
  session: number;
  title: string;
  postTitle?: string;
  deadline?: string;
  deadlineIso?: string;
  itemDate?: string | null; // YYYY-MM-DD in WIB
  url: string;
  edlinkDone: boolean;
  manualDone: boolean;
  isCompleted: boolean;
};

export type PersistedKuliahCourse = {
  classId: string;
  name: string;
  classCode: string;
  semester: number;
  lecturer: string;
  url: string;
  schedule?: CourseScheduleInfo;
  sessions?: CourseSessionInfo[];
  items: PersistedKuliahItem[];
};

export type PersistedKuliahSnapshot = {
  userId: string;
  version: number;
  updatedAt: string;
  updatedAtMs: number;
  semester: number;
  semesterLabel: string;
  academicPeriod: string;
  currentSession: number;
  availableSessions: number[];
  courses: PersistedKuliahCourse[];
  storageMode: "dedicated_tables" | "supabase_compat" | "empty";
};

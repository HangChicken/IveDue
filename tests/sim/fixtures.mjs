// Synthetic but Ivey-shaped Canvas API data, with dates relative to "now" in Toronto time.
// Used only by tests/sim/server.mjs for visual end-to-end checks.

const TZ_OFFSET_H = 5; // EST (late Nov–Mar). Good enough for a local simulator.

function torontoToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const m = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
  return { y: m.year, mo: m.month, d: m.day };
}

export function at(dayOffset, hhmm, now = new Date()) {
  const { y, mo, d } = torontoToday(now);
  const [h, mi] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(y, mo - 1, d + dayOffset, h + TZ_OFFSET_H, mi, 0)).toISOString();
}

function weekday(dayOffset, now = new Date()) {
  const { y, mo, d } = torontoToday(now);
  return new Date(Date.UTC(y, mo - 1, d + dayOffset)).getUTCDay(); // 0 Sun
}

const ORIGIN = "https://learn.ivey.ca";

export const COURSES = [
  { id: "6881", name: "9047-Digital Transformation", code: "9047-1 DT" },
  { id: "6885", name: "9073-Digital Essentials 1", code: "9073-1 DE1" },
  { id: "6888", name: "9084-Ivey Essentials Finance", code: "9084-2 IEF" },
  { id: "6889", name: "9085-Ivey Essentials Leadership", code: "9085-2 IEL" },
  { id: "6890", name: "9086-Ivey Essentials Operations", code: "9086-2 IEO" },
  { id: "5001", name: "MSc Career Management", code: "CAREER-MSC", shell: true }
];

export function courses() {
  return COURSES.map((c) => ({
    id: c.id,
    name: c.name,
    course_code: c.code,
    workflow_state: "available",
    start_at: "2026-09-01T04:00:00Z",
    end_at: null,
    time_zone: "America/Toronto",
    uuid: `sim-${c.id}`,
    term: { id: "412", name: c.shell ? "Default Term" : "Term 2026 Fall", start_at: null, end_at: null, workflow_state: "active" },
    enrollments: [{ type: "student", role: "StudentEnrollment", enrollment_state: "active", user_id: "100001", computed_current_score: 84.2 }]
  }));
}

export function tabs(cid) {
  return [
    { id: "home", label: "Home", type: "internal", html_url: `/courses/${cid}`, visibility: "public", hidden: false },
    { id: "announcements", label: "Announcements", type: "internal", html_url: `/courses/${cid}/announcements` },
    { id: "modules", label: "Modules", type: "internal", html_url: `/courses/${cid}/modules` },
    { id: "assignments", label: "Assignments", type: "internal", html_url: `/courses/${cid}/assignments` },
    { id: "files", label: "Files", type: "internal", html_url: `/courses/${cid}/files` },
    { id: "grades", label: "Grades", type: "internal", html_url: `/courses/${cid}/grades` },
    { id: "people", label: "People", type: "internal", html_url: `/courses/${cid}/users` }
  ];
}

export function modules(cid) {
  const out = [];
  for (let n = 8; n <= 12; n += 1) {
    out.push({
      id: `${cid}${n}0`,
      position: n,
      name: `Session #${n}`,
      items: [
        { id: `${cid}${n}1`, position: 1, title: `Session ${n} Prep: Case reading`, type: "File", content_id: `${cid}${n}91`, module_id: `${cid}${n}0`, html_url: `${ORIGIN}/courses/${cid}/modules/items/${cid}${n}1` },
        { id: `${cid}${n}2`, position: 2, title: `Session ${n} Slides`, type: "File", content_id: `${cid}${n}92`, module_id: `${cid}${n}0`, html_url: `${ORIGIN}/courses/${cid}/modules/items/${cid}${n}2` },
        { id: `${cid}${n}3`, position: 3, title: `Session ${n} Post-class quiz`, type: "Quiz", module_id: `${cid}${n}0`, html_url: `${ORIGIN}/courses/${cid}/modules/items/${cid}${n}3` }
      ]
    });
  }
  return out;
}

function sub(aid, opts = {}) {
  return {
    id: `9${aid}`,
    assignment_id: aid,
    user_id: "100001",
    workflow_state: opts.graded ? "graded" : opts.submitted ? "submitted" : "unsubmitted",
    submitted_at: opts.submitted || opts.graded ? at(-3, "20:00") : null,
    score: opts.score ?? null,
    grade: opts.score != null ? String(opts.score) : null,
    missing: Boolean(opts.missing),
    late: false,
    excused: null
  };
}

function assignment(cid, aid, name, dueAt, points, opts = {}) {
  return {
    id: aid,
    course_id: cid,
    assignment_group_id: `${cid}01`,
    name,
    description: `<p>${name}. Submit on Canvas.</p>`,
    due_at: dueAt,
    unlock_at: null,
    lock_at: null,
    locked_for_user: false,
    points_possible: points,
    group_category_id: opts.group ? "4001" : null,
    submission_types: opts.types || ["online_upload"],
    html_url: `${ORIGIN}/courses/${cid}/assignments/${aid}`,
    published: true,
    workflow_state: "published",
    submission: sub(aid, opts)
  };
}

export function assignmentGroups(cid, now = new Date()) {
  const A = {
    "6881": [
      assignment("6881", "49001", "Digital Leadership Handbook", at(0, "23:59", now), 30, { group: true }),
      assignment("6881", "49002", "Platform Strategy Memo", at(4, "23:59", now), 20),
      assignment("6881", "49003", "Case Analysis 1", at(-9, "23:59", now), 20, { graded: true, score: 17 })
    ],
    "6885": [
      assignment("6885", "49101", "Coursera: Data Fundamentals certificate", at(12, "23:55", now), 10),
      assignment("6885", "49102", "Excel Modelling Check-in", at(-2, "23:59", now), 10, { missing: true })
    ],
    "6888": [
      assignment("6888", "49453", "Progress Check Questions 4: DDM Valuation in Practice", at(1, "09:30", now), 5, { types: ["online_quiz"] }),
      assignment("6888", "49454", "Progress Check Questions 5: Capital Structure", at(3, "09:30", now), 5, { types: ["online_quiz"] }),
      assignment("6888", "49455", "Finance Midterm Exam", at(8, "09:00", now), 40, { types: ["on_paper"] }),
      assignment("6888", "49456", "Progress Check Questions 3: Intro to Equity", at(-6, "09:30", now), 5, { graded: true, score: 4.5, types: ["online_quiz"] })
    ],
    "6889": [
      assignment("6889", "49501", "Leadership Reflection Paper", at(2, "23:59", now), 25),
      assignment("6889", "49502", "Peer Feedback Survey", at(-4, "23:59", now), 5, { graded: true, score: 5 })
    ],
    "6890": [
      assignment("6890", "49601", "Process Analysis Group Report", at(5, "23:59", now), 30, { group: true }),
      assignment("6890", "49602", "Operations Quiz 2", at(-5, "11:00", now), 10, { graded: true, score: 8, types: ["online_quiz"] })
    ]
  };
  return [
    { id: `${cid}01`, name: "Assignments", position: 1, group_weight: 0, assignments: A[cid] || [] }
  ];
}

const CLASS_SLOTS = [
  { cid: "6888", start: "09:40", end: "11:00", room: "1340" },
  { cid: "6890", start: "11:30", end: "12:50", room: "1340" },
  { cid: "6889", start: "14:10", end: "15:30", room: "1340" }
];

export function plannerItems(now = new Date()) {
  const items = [];
  let evId = 70000;
  for (let off = -3; off <= 9; off += 1) {
    const wd = weekday(off, now);
    if (wd === 0 || wd === 6) continue;
    CLASS_SLOTS.forEach((slot, i) => {
      if (wd === 3 && i === 2) return; // Wednesday afternoon free
      const c = COURSES.find((x) => x.id === slot.cid);
      const session = 10 + Math.floor((off + 3) / 2);
      evId += 1;
      items.push({
        context_type: "Course",
        course_id: c.id,
        context_name: c.name,
        plannable_type: "calendar_event",
        plannable_id: String(evId),
        plannable_date: at(off, slot.start, now),
        html_url: `${ORIGIN}/calendar?event_id=${evId}&include_contexts=course_${c.id}`,
        new_activity: false,
        planner_override: null,
        submissions: false,
        plannable: {
          id: String(evId),
          title: `${c.name} (Session ${session})`,
          description: "",
          start_at: at(off, slot.start, now),
          end_at: at(off, slot.end, now),
          all_day: false,
          location_name: slot.room
        }
      });
    });
  }
  // Exam
  items.push({
    context_type: "Course",
    course_id: "6888",
    context_name: "9084-Ivey Essentials Finance",
    plannable_type: "calendar_event",
    plannable_id: "79999",
    plannable_date: at(8, "09:00", now),
    html_url: `${ORIGIN}/calendar?event_id=79999`,
    submissions: false,
    plannable: { id: "79999", title: "IEF Midterm Exam", description: "Exam", start_at: at(8, "09:00", now), end_at: at(8, "11:00", now), all_day: false, location_name: "1R40" }
  });
  // Assignments as planner items
  for (const c of COURSES) {
    for (const g of assignmentGroups(c.id, now)) {
      for (const a of g.assignments) {
        items.push({
          context_type: "Course",
          course_id: c.id,
          context_name: c.name,
          plannable_type: a.submission_types.includes("online_quiz") ? "quiz" : "assignment",
          plannable_id: a.id,
          plannable_date: a.due_at,
          html_url: `/courses/${c.id}/assignments/${a.id}`,
          new_activity: false,
          planner_override: null,
          submissions: { submitted: a.submission.workflow_state !== "unsubmitted", excused: false, graded: a.submission.workflow_state === "graded", late: false, missing: a.submission.missing, needs_grading: false, has_feedback: false, redo_request: false, posted_at: null },
          plannable: { id: a.id, title: a.name, due_at: a.due_at, lock_at: null, points_possible: a.points_possible, assignment_id: a.id }
        });
      }
    }
  }
  return items;
}

export function announcements(now = new Date()) {
  return [
    {
      id: "67601",
      context_code: "course_6885",
      title: "Digital Essentials 2 Coursera content is now available for early access",
      message: "<p>Hi all,</p><p>The DE2 Coursera modules are open. They are optional until January.</p><p>Best,<br>Prof. Chen</p>",
      posted_at: at(0, "08:12", now),
      created_at: at(0, "08:12", now),
      html_url: `${ORIGIN}/courses/6885/discussion_topics/67601`,
      is_announcement: true,
      read_state: "unread",
      published: true,
      user_name: "Prof. Chen",
      author: { id: "200002", display_name: "Prof. Chen" }
    },
    {
      id: "67578",
      context_code: "course_6888",
      title: "Midterm logistics and allowed calculator",
      message: "<p>The midterm is closed book. Bring a BA II Plus.</p>",
      posted_at: at(-2, "13:38", now),
      created_at: at(-2, "13:38", now),
      html_url: `${ORIGIN}/courses/6888/discussion_topics/67578`,
      is_announcement: true,
      read_state: "read",
      published: true,
      user_name: "Prof. Patel",
      author: { id: "200003", display_name: "Prof. Patel" }
    }
  ];
}

export function activityStream(now = new Date()) {
  return [
    {
      created_at: at(-2, "14:30", now),
      updated_at: at(-2, "14:30", now),
      id: "4322706",
      title: "Assignment Due Date Changed: Progress Check Questions 4: DDM Valuation in Practice, 9084-Ivey Essentials Finance",
      message: "\nThe due date for the assignment has changed.\n",
      type: "Message",
      read_state: false,
      context_type: "Course",
      course_id: "6888",
      notification_category: "Due Date",
      url: `${ORIGIN}/courses/6888/assignments/49453`,
      html_url: `${ORIGIN}/courses/6888/assignments/49453`
    },
    {
      created_at: at(-1, "20:15", now),
      updated_at: at(-1, "20:15", now),
      id: "4329901",
      title: "Case Analysis 1",
      type: "Submission",
      read_state: false,
      context_type: "Course",
      course_id: "6881",
      score: 17,
      grade: "17",
      assignment: { id: "49003", name: "Case Analysis 1", points_possible: 20 },
      submission_comments: [{ author_name: "Prof. Rivera", comment: "Clear framing. The recommendation needed numbers." }],
      html_url: `${ORIGIN}/courses/6881/assignments/49003/submissions/100001`
    }
  ];
}

export function conversations(now = new Date()) {
  return [
    {
      id: "880001",
      subject: "Team 7 meeting moved",
      last_message: "Can we do 1 PM tomorrow in 1231 instead?",
      last_message_at: at(-1, "18:02", now),
      workflow_state: "unread",
      context_name: "9086-Ivey Essentials Operations",
      context_code: "course_6890",
      participants: [{ id: "100002", name: "Maya Singh" }]
    }
  ];
}

export function folders(cid) {
  return [
    { id: `${cid}900`, full_name: "course files", name: "course files", parent_folder_id: null },
    { id: `${cid}901`, full_name: "course files/Session 10", name: "Session 10", parent_folder_id: `${cid}900` },
    { id: `${cid}902`, full_name: "course files/Session 11", name: "Session 11", parent_folder_id: `${cid}900` }
  ];
}

export function files(cid, now = new Date()) {
  const c = COURSES.find((x) => x.id === cid);
  const short = c ? c.code.split(" ").pop() : "X";
  const mk = (id, name, folder, ct, size) => ({
    id,
    display_name: name,
    filename: name,
    folder_id: folder,
    "content-type": ct,
    size,
    url: `${ORIGIN}/files/${id}/download?download_frd=1`,
    updated_at: at(-1, "10:00", now),
    created_at: at(-5, "10:00", now),
    locked_for_user: false,
    hidden_for_user: false
  });
  return [
    mk(`${cid}1`, `${short} Session 10 Slides.pdf`, `${cid}901`, "application/pdf", 2_400_000),
    mk(`${cid}2`, `${short} Session 10 Case.pdf`, `${cid}901`, "application/pdf", 1_100_000),
    mk(`${cid}3`, `${short} Session 11 Exhibits.xlsx`, `${cid}902`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 340_000)
  ];
}

export function submissions(cid) {
  if (cid !== "6881") return [];
  return [
    {
      id: "949003",
      assignment_id: "49003",
      score: 17,
      grade: "17",
      submission_comments: [{ id: "1", author_id: "200001", author_name: "Prof. Rivera", comment: "Clear framing. The recommendation needed numbers.", created_at: "2026-11-27T20:15:00Z" }],
      assignment: { id: "49003", name: "Case Analysis 1", points_possible: 20, course_id: "6881", html_url: `${ORIGIN}/courses/6881/assignments/49003` }
    }
  ];
}

export function groups() {
  return [
    {
      id: "4001",
      name: "Learning Team 7",
      course_id: "6890",
      group_category_id: "300",
      members_count: 5,
      users: [
        { id: "100001", name: "Steve Jin", login_id: "sjin.msc2027@ivey.ca" },
        { id: "100002", name: "Maya Singh", login_id: "msingh.msc2027@ivey.ca" },
        { id: "100003", name: "Daniel Okafor", login_id: "dokafor.msc2027@ivey.ca" },
        { id: "100004", name: "Léa Tremblay", login_id: "ltremblay.msc2027@ivey.ca" },
        { id: "100005", name: "Arjun Mehta", login_id: "amehta.msc2027@ivey.ca" }
      ]
    }
  ];
}

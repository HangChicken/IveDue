import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeGroups,
  mapSubmissionCommentsToNotifications,
  buildNotificationsFeed
} from "../extension/src/services/sync-service.js";

test("normalizeGroups maps Learning Team roster, emails, and group task counts", () => {
  const coursesById = new Map([
    ["1001", { id: "1001", courseCode: "9047 DT", name: "9047-Digital Transformation" }]
  ]);
  const rawGroups = [
    {
      id: "701",
      name: "Learning Team 4",
      course_id: "1001",
      members_count: 3,
      users: null
    },
    {
      id: "702",
      name: "Old Term Team",
      course_id: "9999",
      members_count: 2
    }
  ];
  const usersByGroupId = new Map([
    [
      "701",
      [
        { id: "12", name: "Priya Patel", sortable_name: "Patel, Priya", email: "ppatel.msc2027@ivey.ca" },
        { id: "10", name: "Alex Chen", sortable_name: "Chen, Alex", email: "achen.msc2027@ivey.ca" }
      ]
    ]
  ]);
  const dues = [{ id: "assignment-1", courseId: "1001", isGroupTask: true }];

  const groups = normalizeGroups(rawGroups, { coursesById, usersByGroupId, dues });
  assert.equal(groups.length, 1, "Inactive/unmatched course groups filtered out");
  assert.equal(groups[0].name, "Learning Team 4");
  assert.equal(groups[0].assignmentCount, 1);
  assert.equal(groups[0].members.length, 2);
  assert.equal(groups[0].members[0].name, "Alex Chen");
  assert.equal(groups[0].members[1].email, "ppatel.msc2027@ivey.ca");
});

test("mapSubmissionCommentsToNotifications excludes student self-comments and deduplicates against activity stream", () => {
  const course = { id: "1001", courseCode: "9084 IEF", name: "Ivey Essentials Finance", contentTabUrl: "https://learn.ivey.ca/courses/1001" };
  const rawSubs = [
    {
      assignment_id: "501",
      score: 18.5,
      assignment: { id: "501", name: "Case Memo 1", points_possible: 20 },
      submission_comments: [
        { id: "c1", author_id: "100001", author_name: "Steve", comment: "Attached updated PDF.", created_at: "2026-11-26T12:00:00Z" },
        { id: "c2", author_id: "9001", author_name: "Prof. Lee", comment: "Great sensitivity table & WACC logic.", created_at: "2026-11-28T09:00:00Z" }
      ]
    },
    {
      assignment_id: "502",
      score: 9,
      assignment: { id: "502", name: "Case Memo 2", points_possible: 10 },
      submission_comments: [
        { id: "c3", author_id: "9001", author_name: "Prof. Lee", comment: "Check working capital sign.", created_at: "2026-11-28T14:00:00Z" }
      ]
    }
  ];

  const feedback = mapSubmissionCommentsToNotifications(rawSubs, { course, selfUserId: "100001" });
  assert.equal(feedback.length, 2);
  assert.equal(feedback[0].category, "feedback");
  assert.equal(feedback[0].authorName, "Prof. Lee");
  assert.match(feedback[0].bodyRawHtml, /Great sensitivity table/);

  // 501 is already covered in activityStream Submission with comment; 502 is NOT in stream -> keeps 502!
  const feed = buildNotificationsFeed({
    activityStream: [
      {
        id: "sub-stream-501",
        type: "Submission",
        course_id: "1001",
        assignment_id: "501",
        score: 18.5,
        assignment: { id: "501", name: "Case Memo 1", points_possible: 20 },
        submission_comments: [{ author_name: "Prof. Lee", comment: "Great sensitivity table & WACC logic." }],
        updated_at: "2026-11-28T09:05:00Z"
      }
    ],
    feedbackNotifications: feedback,
    coursesById: new Map([["1001", course]])
  });

  const fbItems = feed.filter((n) => n.category === "feedback");
  assert.equal(fbItems.length, 1);
  assert.equal(fbItems[0].title, "Feedback: Case Memo 2");
});

// Days and hours typed in words (src/whenwords.ts, docs/design/todoist-style.md sections 3 and 5). Run with `npm test`.

import assert from 'node:assert/strict';
import { type Clock, cutOf, readWhen, repeats } from './whenwords';

/** A Thursday. */
const TODAY = '2026-12-24';

/** What a line says, as "start" or "start..end" or the period, then the hour; null when it says nothing. */
const said = (line: string, today = TODAY, clock?: Clock): string | null => {
  const r = readWhen(line, today, [], clock);
  if (!r) return null;
  const when = 'in' in r.when ? r.when.in : r.when.start;
  return r.hour ? `${when} ${r.hour.hour}:${String(r.hour.minute).padStart(2, '0')}` : when;
};
/** The words of [line] that say it. */
const words = (line: string): string | null => { const r = readWhen(line, TODAY); return r ? line.slice(r.words.from, r.words.to) : null; };
/** The line with them taken out. */
const left = (line: string): string => { const c = cutOf(line, readWhen(line, TODAY)!.words); return line.slice(0, c.from) + line.slice(c.to); };
const each = (today: string, cases: [string, string | null][]): void => {
  for (const [line, want] of cases) assert.equal(said(line, today), want, line);
};

// ---- one day ----
each(TODAY, [
  ['今天交报告', '2026-12-24'], ['明天交报告', '2026-12-25'], ['后天交报告', '2026-12-26'], ['後天交報告', '2026-12-26'],
  ['大后天交报告', '2026-12-27'], ['大後天交報告', '2026-12-27'], ['3 天后复查', '2026-12-27'], ['三天後複查', '2026-12-27'], ['３天后复查', '2026-12-27'],
  ['today: pay rent', '2026-12-24'], ['pay rent tomorrow', '2026-12-25'], ['Pay rent TMR', '2026-12-25'], ['call Ann in 3 days', '2026-12-27'],
]);

// ---- weekdays: the next one to come (today counts), next week's, the week after's ----
each(TODAY, [
  ['周五开会', '2026-12-25'], ['星期五开会', '2026-12-25'], ['礼拜五开会', '2026-12-25'], ['禮拜五開會', '2026-12-25'], ['週五開會', '2026-12-25'],
  ['周四开会', '2026-12-24'], ['周三开会', '2026-12-30'], ['星期天打扫', '2026-12-27'], ['周日打扫', '2026-12-27'],
  ['下周五开会', '2027-01-01'], ['下星期五开会', '2027-01-01'], ['下个星期三开会', '2026-12-30'], ['下下周三开会', '2027-01-06'], ['这周五开会', '2026-12-25'],
  ['这周一开会', null],
  ['call Ann Friday', '2026-12-25'], ['Friday call Ann', '2026-12-25'], ['call Ann fri', '2026-12-25'], ['call Ann next Friday', '2027-01-01'], ['submit on Monday', '2026-12-28'],
  ['确认一下周五的事情吧', null], ['提醒一下周五开会', '2026-12-25'], ['剩下周三交', '2026-12-30'],
]);

// ---- dates ----
each(TODAY, [
  ['12 月 31 日交', '2026-12-31'], ['12月31号交', '2026-12-31'], ['十二月三十一日交', '2026-12-31'], ['31 号交租', '2026-12-31'], ['十五号交租', '2027-01-15'],
  ['月底交账', '2026-12-31'], ['下个月底交账', '2027-01-31'], ['2月底交账', '2027-02-28'], ['2026-12-31 交', '2026-12-31'], ['2027年3月2日交', '2027-03-02'],
  ['pay Dec 31', '2026-12-31'], ['pay 31 Dec', '2026-12-31'], ['pay December 31st', '2026-12-31'], ['pay Dec 31 2027', '2027-12-31'],
  // Over already: next year's (or next month's). With its year written and over: a note of the past.
  ['12月1日体检', '2027-12-01'], ['体检 Dec 1', '2027-12-01'], ['1号交租', '2027-01-01'],
  ['2024-05-01 搬家记录', null], ['2024年5月1日的事', null], ['moved May 1 2024', null],
  ['2月30日交', null],
]);
each('2027-01-30', [['31号交', '2027-01-31'], ['29号交', '2027-03-29']]);

// ---- a stretch of time: the whole week or month, not its Monday ----
each(TODAY, [
  ['这周整理照片', '2026-W52'], ['这个星期整理照片', '2026-W52'], ['下周整理照片', '2026-W53'], ['下週整理照片', '2026-W53'],
  ['这个月交税', '2026-12'], ['下个月交税', '2027-01'], ['下個月交稅', '2027-01'],
  ['this week: tidy photos', '2026-W52'], ['tidy photos next week', '2026-W53'], ['tax next month', '2027-01'],
]);

// ---- hours: beside a day ----
each(TODAY, [
  ['明天下午 3 点开会', '2026-12-25 15:00'], ['明天下午3点开会', '2026-12-25 15:00'], ['周五晚上8点半吃饭', '2026-12-25 20:30'], ['明天 3 点开会', '2026-12-25 15:00'],
  ['明天9点开会', '2026-12-25 9:00'], ['明天12点吃饭', '2026-12-25 12:00'], ['明天 15:30 开会', '2026-12-25 15:30'], ['明天三点一刻', null],
  ['明天三点一刻出门', '2026-12-25 15:15'], ['今晚看电影', '2026-12-24 20:00'], ['今晚8点看电影', '2026-12-24 20:00'],
  ['下午3点 明天 开会', '2026-12-25 15:00'], ['call Ann Fri 3pm', '2026-12-25 15:00'], ['Friday 3pm call Ann', '2026-12-25 15:00'],
  // Three letters count at the tail only.
  ['Fri 3pm call Ann', null], ['call Ann Friday at 3pm', '2026-12-25 15:00'],
  ['call Ann tomorrow 15:30', '2026-12-25 15:30'], ['tomorrow at 9am standup', '2026-12-25 9:00'], ['3:30pm tomorrow dentist', '2026-12-25 15:30'],
  // Hour words away from the day say nothing about it.
  ['明天交 3 点意见', '2026-12-25'],
]);
assert.equal(readWhen('明晚聚餐', TODAY)!.evening, true);
assert.equal(readWhen('明天聚餐', TODAY)!.evening, false);
// Without the clock an hour with no day says nothing.
assert.equal(said('下午3点开会'), null);

// ---- what looks like a time and is not (section 5) ----
each(TODAY, [
  ['买两点心', null], ['一点都不难', null], ['三点水旁', null], ['三月的狮子', null], ['今天的报纸', null], ["Friday's notes", null],
  ['march in the parade', null], ['call May', null], ['watch Friday Night Lights', null], ['Sat exam practice', null], ['read about the sun', null],
  ['fix 3/4 inch pipe', null], ['version 1.2', null], ['Q3 报告', null],
  ['把周五的会改到下周一', null], ['看到明天', null], ['open until Friday', null], ['周一到周三出差', null], ['Dec 1-3 trip', null],
  ['每周五倒垃圾', null], ['每个星期五倒垃圾', null], ['every Monday', null], ['water plants every other Friday', null],
  ['看“明天”这部片', null], ['run `tomorrow` now', null], ['看 [[明天]]', null], ['https://a.com/today', null], ['《明天》影评', null],
  ['说明天气不好', null], ['然后天黑了', null], ['坐3号线', null], ['去5号楼', null], ['上周五开会记录', null], ['两周日记', null], ['看这周围', null], ['下周末去玩', null],
  // These are read wrong, and the person sees it marked and taps it back (section 5).
  ['明天会更好', '2026-12-25'], ['星期五餐厅', '2026-12-25'], ['Today show', '2026-12-24'],
]);
// The same Chinese words beside a day are still not an hour.
each(TODAY, [['明天两点心', '2026-12-25'], ['明天一点都不难', '2026-12-25']]);

// ---- of two days, the later one; the whole title a time: nothing; signs beside them do not count ----
each(TODAY, [
  ['周五前做好，明天先看', '2026-12-25'], ['明天订下周五票', '2027-01-01'], ['明天看下周五的票', '2026-12-25'],
  ['明天', null], ['明天下午3点', null], ['tomorrow', null], ['Fri 3pm', null], ['明天 #工作', null],
  ['交报告 明天 !1 #工作', '2026-12-25'], ['report fri !1 @work', '2026-12-25'],
]);

// ---- the words, and the line without them ----
assert.equal(words('call Ann on Friday'), 'on Friday');
assert.equal(left('call Ann on Friday'), 'call Ann');
assert.equal(left('明天开会'), '开会');
assert.equal(left('明天 开会'), '开会');
assert.equal(left('买菜 明天'), '买菜');
assert.equal(left('明天，买菜'), '买菜');
assert.equal(left('Call Ann, tomorrow'), 'Call Ann');
assert.equal(left('pay rent today !1'), 'pay rent !1');
assert.equal(left('tomorrow call Ann'), 'call Ann');

// ---- words made plain (pasted, or tapped back) are not read; the other day in the line is ----
assert.equal(readWhen('明天开会', TODAY, [{ from: 0, to: 2 }]), null);
assert.equal(readWhen('周五前做好，明天看', TODAY, [{ from: 6, to: 8 }])!.words.from, 0);

// ---- repeating is said ----
for (const line of ['每周五倒垃圾', '每天喝水', '每个月交租', 'every Monday', 'stretch every day']) assert.ok(repeats(line), line);
for (const line of ['周五倒垃圾', 'everyone today', '每个人一份', '看“每天”']) assert.ok(!repeats(line), line);

// ---- a number that is part of something else is no hour and no date ----
each(TODAY, [['明天1.2点', '2026-12-25'], ['明天第3点', '2026-12-25'], ['明天 1:30:45', '2026-12-25'], ['明天 v2.3pm', '2026-12-25'], ['no 12026-12-31', null]]);

// Words not read are still words of the title.
assert.ok(readWhen('Report due 周五', TODAY, [{ from: 0, to: 10 }]));
assert.equal(said('《明天》 周五'), '2026-12-25');

// ---- the month or the year said before a day goes with it ----
each('2026-12-10', [
  ['下个月15号交租', '2027-01-15'], ['下个月15日交租', '2027-01-15'], ['下月5号交', '2027-01-05'], ['下个月的15号交', '2027-01-15'],
  ['这个月15号交租', '2026-12-15'], ['本月15日交', '2026-12-15'], ['这个月5号的事', null], ['这个月5号交', null],
  ['明年3月2日交', '2027-03-02'], ['后年3月2日交', '2028-03-02'], ['今年12月31日交', '2026-12-31'], ['今年3月2日交', null], ['去年12月31日交的', null],
]);
each('2027-01-10', [['明年3月2日交', '2028-03-02']]);
assert.equal(left('下个月15号交租'), '交租');

// ---- "the day after tomorrow", "last Friday": the word before changes the day ----
each(TODAY, [
  ['pay the day after tomorrow', '2026-12-26'], ['day after tomorrow: pay', '2026-12-26'],
  ['notes from last Friday', null], ['past Monday', null], ['the week after next week', null], ['next next week', null], ['after Friday', null],
]);

// ---- a deadline ("by Friday", "周五前") keeps its words; "since", "from" are not read ----
for (const line of ['report before Friday', 'report by Friday', 'submit by tomorrow', '周五前交', '周五之前交', '明天以前做完']) {
  const r = readWhen(line, TODAY);
  assert.ok(r && r.keep, line);
}
assert.equal(readWhen('周五交', TODAY)!.keep, false);
// TD2: the hour goes into the Daywheel, so "今晚" leaves the title like any day.
assert.equal(readWhen('今晚看电影', TODAY)!.keep, false);
each(TODAY, [['since Monday', null], ['from Friday', null], ['从明天开始跑步', null], ['自周五起', null]]);

// ================================================================ TD2: the hour goes into the Daywheel

// ---- "今晚", "明晚" are 20:00, or the hour typed beside them ----
each(TODAY, [['明晚聚餐', '2026-12-25 20:00'], ['今晚8点半看电影', '2026-12-24 20:30'], ['明晚10点看球', '2026-12-25 22:00']]);
// An hour that cannot be made out, or one elsewhere in the line: no 20:00 is made up, and the words stay.
for (const line of ['今晚12点看球', '今晚看电影 9点的那场']) {
  const r = readWhen(line, TODAY)!;
  assert.deepEqual([r.hour, r.keep], [null, true], line);
}

// ---- the words that say the time are the day's and the hour's, in one piece ----
assert.equal(words('明天下午 3 点开会'), '明天下午 3 点');
assert.equal(left('明天下午 3 点开会'), '开会');
assert.equal(left('下午3点 明天 开会'), '开会');
assert.equal(left('call Ann tomorrow at 3pm'), 'call Ann');
assert.equal(left('Friday 3pm call Ann'), 'call Ann');
assert.equal(left('今晚看电影'), '看电影');
assert.equal(left('周五晚上8点半吃饭 #家'), '吃饭 #家');

// ---- a deadline, a span of hours, a description, a week: no hour is taken, and its words stay ----
for (const [line, rest] of [
  ['周五下午3点前交', '周五下午3点前交'], ['report by tomorrow 3pm', 'report by tomorrow 3pm'],
  ['明天下午3点到5点开会', '下午3点到5点开会'], ['meet tomorrow 3pm-5pm', 'meet 3pm-5pm'],
  ['明天下午3点的会', '下午3点的会'], ['下周 3pm review', '3pm review'],
]) {
  const r = readWhen(line, TODAY)!;
  assert.equal(r.hour, null, line);
  if (!r.keep) assert.equal(left(line), rest, line);
  else assert.equal(line, rest);
}

// ---- only an hour: today, or tomorrow when it is over ----
const AT10: Clock = { now: 10, start: 0 };
const eachAt = (clock: Clock, cases: [string, string | null][]): void => {
  for (const [line, want] of cases) assert.equal(said(line, TODAY, clock), want, line);
};
eachAt(AT10, [
  ['下午3点开会', '2026-12-24 15:00'], ['晚上8点半吃饭', '2026-12-24 20:30'], ['早上9点跑步', '2026-12-25 9:00'], ['上午11点看牙', '2026-12-24 11:00'],
  ['call Ann 3pm', '2026-12-24 15:00'], ['3:30pm dentist', '2026-12-24 15:30'], ['standup at 9am', '2026-12-25 9:00'], ['call Ann 15:30', '2026-12-24 15:30'],
  ['09:00 standup', '2026-12-25 9:00'], ['at 9:30 standup', '2026-12-25 9:30'],
  // Not said clearly enough on its own.
  ['3点开会', null], ['8点半开会', null], ['John 3:16', null], ['score 2:1', null], ['ratio 4:30', null], ['买两点心', null],
  // A deadline, a span, a description, something that repeats, a start; in the middle of an English line.
  ['下午3点前交', null], ['report by 3pm', null], ['下午3点到5点开会', null], ['meet 3pm-5pm', null], ['下午3点的会议纪要', null],
  ['每天下午3点吃药', null], ['every day at 9am', null], ['从下午3点开始', null], ['watch 3pm to Yuma tonight', null], ['the 9am show notes', null],
  // Another day than today or tomorrow is meant, though it is not read.
  ['昨天下午3点开会记录', null], ['上周下午3点', null], ['每周五下午3点', null], ['到明天下午3点', null], ['yesterday 3pm notes', null], ['3/4 下午3点', null], ['the 5th at 3pm', null],
  // Nothing but the hour: the Node would have no name.
  ['下午3点', null], ['3pm', null], ['3pm #work', null],
]);
eachAt({ now: 15.5, start: 0 }, [['下午3点开会', '2026-12-25 15:00'], ['下午3点半开会', '2026-12-24 15:30']]);
// With ☀ / ☾ the day starts at 06:00: the night's small hours are still today's, and at 1:30 (25.5) 15:00 is the next day's.
eachAt({ now: 23, start: 6 }, [['凌晨1点看球', '2026-12-24 1:00']]);
eachAt({ now: 25.5, start: 6 }, [['凌晨2点看球', '2026-12-24 2:00'], ['下午3点开会', '2026-12-25 15:00']]);
eachAt({ now: 23, start: 0 }, [['凌晨1点看球', '2026-12-25 1:00']]);
assert.equal(readWhen('下午3点开会', TODAY, [{ from: 0, to: 4 }], AT10), null);
assert.equal(readWhen('明天下午3点开会', TODAY, [{ from: 0, to: 6 }], AT10), null);

// ---- found in review: each of these booked a wrong hour or cut a title ----
// A small hour of an evening or a night is not the afternoon: no hour is made up, and the words stay.
for (const [line, rest] of [['今晚1点看球', '今晚1点看球'], ['明天晚上1点看球', '晚上1点看球'], ['明晚2点看球', '明晚2点看球'], ['明天夜里3点值班', '夜里3点值班']]) {
  const r = readWhen(line, TODAY)!;
  assert.equal(r.hour, null, line);
  assert.equal(r.keep ? line : left(line), rest, line);
}
assert.equal(readWhen('晚上1点看球', TODAY, [], AT10), null);
assert.equal(said('明天晚上5点吃饭'), '2026-12-25 17:00');
// A span that ends in 中午, 凌晨 and the like, and "after", "until", "以后" beside a day: no hour.
for (const [line, rest] of [
  ['明天早上9点到中午12点上课', '早上9点到中午12点上课'], ['明天晚上11点到凌晨1点值班', '晚上11点到凌晨1点值班'],
  ['明天下午3点以后打电话', '下午3点以后打电话'], ['明天下午3点之后打电话', '下午3点之后打电话'],
  ['call Ann after 3pm tomorrow', 'call Ann after 3pm'], ['free until 3pm tomorrow', 'free until 3pm'],
]) {
  assert.equal(readWhen(line, TODAY)!.hour, null, line);
  assert.equal(left(line), rest, line);
}
// "tonight" is not read as a day: a morning hour beside it says nothing, an evening one is today's.
eachAt(AT10, [['lunch tonight at 9:00', null], ['this morning at 9am standup', null], ['dinner tonight 8pm', '2026-12-24 20:00'], ['8pm dinner tonight', '2026-12-24 20:00']]);

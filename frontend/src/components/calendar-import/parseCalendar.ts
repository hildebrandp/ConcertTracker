import ICAL from "ical.js";

export interface CalendarEvent {
  name: string;
  date: string;
  time: string;
  location: string;
  description: string;
}

export type CalendarPreview = { events: CalendarEvent[]; skipped: number };

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export function isCalendarDate(value: string) {
  if (!datePattern.test(value) || Number(value.slice(0, 4)) < 1000) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function calendarSqlDatetime(date: string, time: string) {
  if (!isCalendarDate(date) || !timePattern.test(time)) return null;
  return `${date} ${time.length === 5 ? `${time}:00` : time}`;
}

function asLocalStart(instant: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    date: `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`,
    time: [instant.getHours(), instant.getMinutes(), instant.getSeconds()].map(pad).join(":"),
  };
}

function propertyText(event: ICAL.Component, name: string) {
  const value = event.getFirstPropertyValue(name);
  return typeof value === "string" ? value.trim() : "";
}

function readEvent(component: ICAL.Component): CalendarEvent | null {
  if (propertyText(component, "status").toUpperCase() === "CANCELLED" ||
      ["rrule", "rdate", "recurrence-id"].some((key) => component.hasProperty(key))) return null;

  const name = propertyText(component, "summary");
  // Read the parsed wall time without invoking ICAL.Time's date normalization.
  const value = component.getFirstProperty("dtstart")?.toJSON()[3];
  if (!name || typeof value !== "string") return null;

  const [date, stamp] = value.split("T");
  if (!date || !isCalendarDate(date)) return null;
  const time = stamp?.replace(/Z$/, "") ?? "";
  if (stamp !== undefined && !timePattern.test(time)) return null;
  const start = stamp?.endsWith("Z") ? asLocalStart(new Date(value)) : { date, time };

  return {
    name,
    ...start,
    location: propertyText(component, "location"),
    description: propertyText(component, "description"),
  };
}

export function parseCalendar(source: string): CalendarPreview {
  const parsed = ICAL.parse(source.replace(/^\uFEFF/, ""));
  const roots = Array.isArray(parsed[0]) ? parsed : [parsed];
  const events: CalendarEvent[] = [];
  let skipped = 0;
  let foundCalendar = false;
  for (const root of roots) {
    const calendar = new ICAL.Component(root);
    if (calendar.name !== "vcalendar") continue;
    foundCalendar = true;
    const cancelled = propertyText(calendar, "method").toUpperCase() === "CANCEL";
    for (const component of calendar.getAllSubcomponents("vevent")) {
      const event = cancelled ? null : readEvent(component);
      if (event) events.push(event);
      else skipped++;
    }
  }
  if (!foundCalendar) throw new Error("Missing VCALENDAR component.");
  events.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  return { events, skipped };
}

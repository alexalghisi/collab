import { meetingEndsAt, meetingInviteContacts, type Meeting, type MeetingDraft } from './types';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const ROOM_IN_TEXT = /(?:\?|&)room=([a-z0-9-]+)/i;

export interface CalendarWindow {
  readonly timeMin: string;
  readonly timeMax: string;
}

export type CalendarQuery = { readonly window: CalendarWindow } | { readonly syncToken: string };

export interface CalendarPage {
  readonly events: GoogleCalendarEvent[];
  readonly nextSyncToken: string | null;
}

export const SYNC_TOKEN_EXPIRED = 'Google Calendar asked for a full resync.';

export interface GoogleCalendarEvent {
  readonly id?: string;
  readonly status?: string;
  readonly summary?: string;
  readonly description?: string;
  readonly location?: string;
  readonly start?: { readonly dateTime?: string; readonly date?: string };
  readonly end?: { readonly dateTime?: string; readonly date?: string };
}

function calendarAttendees(
  meeting: Meeting,
): { attendees: Array<{ email: string }> } | Record<string, never> {
  const emails = meetingInviteContacts(meeting).filter((value) => value.includes('@'));
  return emails.length > 0 ? { attendees: emails.map((email) => ({ email })) } : {};
}

interface CalendarErrorBody {
  readonly error?: {
    readonly message?: string;
    readonly errors?: ReadonlyArray<{ readonly reason?: string }>;
  };
}

export function calendarWindow(now = Date.now()): CalendarWindow {
  const past = new Date(now);
  past.setUTCDate(past.getUTCDate() - 30);
  const future = new Date(now);
  future.setUTCFullYear(future.getUTCFullYear() + 1);
  return { timeMin: past.toISOString(), timeMax: future.toISOString() };
}

export function eventStartsAt(event: GoogleCalendarEvent): number | null {
  const value = event.start?.dateTime ?? event.start?.date;
  if (!value) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function eventDurationMinutes(event: GoogleCalendarEvent, startsAt: number): number {
  const value = event.end?.dateTime ?? event.end?.date;
  if (!value) {
    return 60;
  }
  const endsAt = Date.parse(value);
  if (!Number.isFinite(endsAt) || endsAt <= startsAt) {
    return 60;
  }
  return Math.max(15, Math.round((endsAt - startsAt) / 60_000));
}

export function roomIdFromEvent(event: GoogleCalendarEvent): string | null {
  const blob = `${event.location ?? ''}\n${event.description ?? ''}`;
  const match = blob.match(ROOM_IN_TEXT);
  return match?.[1] ?? null;
}

export function meetingFromGoogleEvent(
  event: GoogleCalendarEvent,
  fallbackRoomId: string,
): MeetingDraft | null {
  if (!event.id || event.status === 'cancelled') {
    return null;
  }
  const startsAt = eventStartsAt(event);
  if (startsAt === null) {
    return null;
  }
  const title = (event.summary ?? '').trim();
  return {
    title: title === '' ? 'Busy' : title,
    roomId: roomIdFromEvent(event) ?? fallbackRoomId,
    startsAt,
    durationMinutes: eventDurationMinutes(event, startsAt),
    description: (event.description ?? '').trim(),
    googleEventId: event.id,
    fromGoogle: true,
  };
}

export const CALENDAR_API_DISABLED =
  'Enable the Google Calendar API in Google Cloud Console for this OAuth client.';

export function calendarApiLibraryUrl(clientId: string): string {
  const project = clientId.split('-')[0] ?? '';
  return `https://console.cloud.google.com/apis/library/calendar.googleapis.com?project=${project}`;
}

export function calendarError(status: number, body: CalendarErrorBody): string {
  const reason = body.error?.errors?.[0]?.reason;
  if (status === 403 && reason === 'accessNotConfigured') {
    return CALENDAR_API_DISABLED;
  }
  if (status === 401 || status === 403) {
    return 'Google Calendar access expired. Connect it again.';
  }
  return typeof body.error?.message === 'string'
    ? body.error.message
    : 'Could not reach Google Calendar.';
}

async function readError(response: Response): Promise<CalendarErrorBody> {
  return (await response.json().catch(() => ({}))) as CalendarErrorBody;
}

function queryParams(query: CalendarQuery): URLSearchParams {
  const params = new URLSearchParams({
    singleEvents: 'true',
    showDeleted: 'true',
    maxResults: '250',
  });
  if ('syncToken' in query) {
    params.set('syncToken', query.syncToken);
    return params;
  }
  params.set('orderBy', 'startTime');
  params.set('timeMin', query.window.timeMin);
  params.set('timeMax', query.window.timeMax);
  return params;
}

export async function listGoogleEvents(
  token: string,
  query: CalendarQuery,
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarPage> {
  const events: GoogleCalendarEvent[] = [];
  let pageToken = '';
  let nextSyncToken: string | null = null;
  do {
    const params = queryParams(query);
    if (pageToken) {
      params.set('pageToken', pageToken);
    }
    const response = await fetchImpl(`${EVENTS_URL}?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await response.json().catch(() => ({}))) as CalendarErrorBody & {
      readonly items?: GoogleCalendarEvent[];
      readonly nextPageToken?: string;
      readonly nextSyncToken?: string;
    };
    if (response.status === 410) {
      throw new Error(SYNC_TOKEN_EXPIRED);
    }
    if (!response.ok) {
      throw new Error(calendarError(response.status, body));
    }
    events.push(...(body.items ?? []));
    nextSyncToken = body.nextSyncToken ?? nextSyncToken;
    pageToken = body.nextPageToken ?? '';
  } while (pageToken);
  return { events, nextSyncToken };
}

/**
 * The Google event id of a Collab meeting, derived from the meeting's own id.
 *
 * A meeting can be pushed by several writers at once: the schedule form, the
 * guest mailer, the live-sync poll, another tab or device. Because they all
 * ask Google for the same id, Google keeps one event and answers the rest with
 * 409, instead of every writer creating its own copy.
 *
 * Google accepts only base32hex characters (a-v, 0-9), which hex digits are.
 */
export function googleEventIdFor(meetingId: string): string {
  const hex = Array.from(meetingId, (char) =>
    (char.codePointAt(0) ?? 0).toString(16).padStart(2, '0'),
  ).join('');
  return `collab${hex}`;
}

function eventFields(meeting: Meeting, inviteLink: string): Record<string, unknown> {
  const joinUrl =
    /^https?:\/\//i.test(inviteLink) && !inviteLink.includes('localhost')
      ? inviteLink
      : `https://alexalghisi.github.io/collab/?room=${encodeURIComponent(meeting.roomId)}`;
  const description = [
    meeting.description,
    `Join Collab meeting: ${joinUrl}\nMeeting ID: ${meeting.roomId}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    summary: meeting.title,
    description,
    location: joinUrl,
    start: { dateTime: new Date(meeting.startsAt).toISOString() },
    end: { dateTime: new Date(meetingEndsAt(meeting)).toISOString() },
    ...calendarAttendees(meeting),
  };
}

async function writeEvent(
  url: string,
  method: 'POST' | 'PATCH',
  token: string,
  fields: Record<string, unknown>,
): Promise<{ readonly status: number; readonly id: string | null; readonly error: string }> {
  const response = await fetch(`${url}?sendUpdates=all`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(fields),
  });
  const body = (await response.json().catch(() => ({}))) as CalendarErrorBody & {
    readonly id?: string;
  };
  const id = response.ok && typeof body.id === 'string' ? body.id : null;
  return { status: response.status, id, error: calendarError(response.status, body) };
}

/**
 * Creates the Google event of a meeting, once. Calling it again for the same
 * meeting (a second writer, a retry) brings the existing event up to date
 * instead of adding a duplicate.
 */
export async function insertGoogleEvent(
  token: string,
  meeting: Meeting,
  inviteLink: string,
): Promise<string> {
  const eventId = googleEventIdFor(meeting.id);
  const created = await writeEvent(EVENTS_URL, 'POST', token, {
    id: eventId,
    ...eventFields(meeting, inviteLink),
    extendedProperties: { private: { collabMeetingId: meeting.id } },
  });
  if (created.id !== null) {
    return created.id;
  }
  if (created.status === 409) {
    return updateGoogleEvent(token, { ...meeting, googleEventId: eventId }, inviteLink);
  }
  throw new Error(created.error);
}

/**
 * Pushes a local edit (time, date, title or description) back to the Google
 * event it came from. Uses PATCH so fields Collab does not manage — attendees,
 * conferencing, reminders — are left untouched on the Google side.
 */
export async function updateGoogleEvent(
  token: string,
  meeting: Meeting,
  inviteLink: string,
): Promise<string> {
  if (!meeting.googleEventId) {
    throw new Error('This meeting is not linked to a Google Calendar event.');
  }
  const updated = await writeEvent(
    `${EVENTS_URL}/${encodeURIComponent(meeting.googleEventId)}`,
    'PATCH',
    token,
    eventFields(meeting, inviteLink),
  );
  if (updated.id === null) {
    throw new Error(updated.error);
  }
  return updated.id;
}

export async function deleteGoogleEvent(token: string, eventId: string): Promise<void> {
  const response = await fetch(`${EVENTS_URL}/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 204 || response.status === 404 || response.status === 410) {
    return;
  }
  if (!response.ok) {
    const error = new Error(calendarError(response.status, await readError(response))) as Error & {
      status: number;
    };
    error.status = response.status;
    throw error;
  }
}

export async function retractGoogleEvent(token: string, meeting: Meeting): Promise<void> {
  if (!meeting.googleEventId) {
    return;
  }
  await deleteGoogleEvent(token, meeting.googleEventId);
}

export function isGoogleUnauthorized(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status: unknown }).status === 401
  );
}

export async function retractCalendarMeeting(
  meeting: Meeting,
  accessToken: string | null,
  requestConsentToken: () => Promise<string>,
  retractEvent: (token: string, meeting: Meeting) => Promise<void> = retractGoogleEvent,
): Promise<void> {
  if (!meeting.googleEventId) {
    return;
  }
  let token = accessToken;
  if (!token) {
    token = await requestConsentToken();
  }
  try {
    await retractEvent(token, meeting);
  } catch (cause) {
    if (!isGoogleUnauthorized(cause)) {
      throw cause;
    }
    token = await requestConsentToken();
    await retractEvent(token, meeting);
  }
}

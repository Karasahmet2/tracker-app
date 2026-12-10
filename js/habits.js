// The habits this app's calendar switches between. The first one is the
// default (its calendar address has no habit part: #/calendar/month/…).
// monthOnly: no Day / Week views.
export const HABITS = [
  { id: 'water', name: 'Water' },
  { id: 'todo', name: 'To-do', cls: 'todo', monthOnly: true },
  { id: 'notes', name: 'Notes', cls: 'notes', monthOnly: true }
];

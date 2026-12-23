/*
  The guest picker's matcher, run in the browser on every keystroke. It follows the same rules as nameMatch in lib/search.js (which
  the server uses): 1 or 2 letters match the start of a word or of the initials ("zb" finds Zee Bangla); 3 or more match anywhere in
  the name or company, or initials that start with them. Phone and email match anywhere. A phone number also matches when spaces,
  dashes or +91 are typed differently from how it was saved.
*/
const WORD = /[\p{L}\p{N}_]+/gu;
const initialsOf = (text) => (text.match(WORD) ?? []).map((w) => w[0]).join('');
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const digitsOf = (text) => text.replace(/\D/g, '');
const withoutCountry = (digits) => (digits.length > 10 && digits.startsWith('91') ? digits.slice(2) : digits);

// Each guest with what is compared already worked out, so a keystroke only compares.
export const indexGuests = (guests) => guests.map((g) => {
  const name = (g.name ?? '').toLowerCase();
  const org = (g.organization ?? '').toLowerCase();
  const phone = (g.phone ?? '').toLowerCase();
  return {
    g,
    name,
    org,
    nameInitials: initialsOf(name),
    orgInitials: initialsOf(org),
    phone,
    digits: digitsOf(phone),
    email: (g.email ?? '').toLowerCase(),
  };
});

function matcher(typed) {
  const letters = typed.replace(/[^a-z0-9]/g, '');
  const wordStart = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(typed)}`, 'u');
  const asInitials = letters.length >= 1 && letters.length <= 8 ? letters : null;
  const inText = letters.length <= 2 ? (text) => wordStart.test(text) : (text) => text.includes(typed);
  // Only something that looks like a number is compared digit by digit.
  let digits = /^\+?[\d\s()-]+$/.test(typed) ? digitsOf(typed) : '';
  if (typed.startsWith('+91')) digits = digits.slice(2);
  else digits = withoutCountry(digits);
  return (x) => inText(x.name) || inText(x.org)
    || Boolean(asInitials && (x.nameInitials.startsWith(asInitials) || x.orgInitials.startsWith(asInitials)))
    || x.phone.includes(typed) || x.email.includes(typed)
    || Boolean(digits && x.digits.includes(digits));
}

// The exact name first, then names that start with the text, then names with a word that does, then the rest. Ties: latest stay first.
function ranked(entries, typed) {
  const wordStart = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(typed)}`, 'u');
  const rank = (x) => (x.name === typed ? 0 : x.name.startsWith(typed) ? 1 : wordStart.test(x.name) ? 2 : 3);
  return entries
    .map((x) => [rank(x), x.g.last_check_in ?? '', x])
    .sort((a, b) => a[0] - b[0] || b[1].localeCompare(a[1]) || a[2].name.localeCompare(b[2].name))
    .map(([, , x]) => x.g);
}

const clean = (query) => query.trim().slice(0, 60).toLowerCase();
export const searchGuests = (index, query) => {
  const typed = clean(query);
  return ranked(index.filter(matcher(typed)), typed);
};
// Guests the server already matched, put in the same order.
export const rankGuests = (guests, query) => ranked(indexGuests(guests), clean(query));

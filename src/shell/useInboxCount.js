import { useInboxItems } from '../screens/useOverviewData';

// How many Inbox items wait, for the sidebar (the revamp, review N1). The
// same records the Inbox shows, so approving one moves both at once, and one
// the bot adds is counted as it lands. A failed read keeps the last count; the
// Inbox itself says what failed.
export function useInboxCount(householdId) {
  return useInboxItems(householdId).filter((item) => item.status === 'pending').length;
}

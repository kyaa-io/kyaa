/**
 * What the database pays for the social actions (record_social_earn, EARN-SOCIAL-ACTIONS-1126), in mileage. The database owns the
 * amount and every limit; the screens only draw the badge from this. Friend add pays the member who asked, when the request is sent.
 */
export const SOCIAL_EARN_POINTS = { comment_like: 1, comment_reply: 1, friend_add: 1 } as const;

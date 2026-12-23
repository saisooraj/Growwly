/**
 * The public "What's new" page (/changelog). Newest first.
 *
 * Each entry opens with why the change was made, in the user's terms, then what it does.
 * Only list what everyone can use: no admin tools, no laptop-only or owner-only features,
 * and nothing before it is live.
 */
export type ChangeKind = 'new' | 'better' | 'fixed'

export interface Change {
  date: string        // YYYY-MM-DD, the day it shipped
  kind: ChangeKind
  title: string
  why: string
  what: string[]
}

export const CHANGELOG: Change[] = [
  {
    date: '2026-12-23', kind: 'fixed', title: 'Categories that stay right',
    why: 'AI chat ignored your category rules, and moving an expense to another category left its refunds behind, so both totals were off.',
    what: [
      'AI chat now follows your category rules, unless you name a category yourself.',
      'Change an expense’s category and its refunds move with it.',
      'If an older refund is in the wrong category, open its expense, tap Update and it moves too.',
    ],
  },
  {
    date: '2026-12-23', kind: 'better', title: 'Overview says things once',
    why: 'The weekly budget, streak, savings rate and emergency fund each showed up in more than one place, and a daily pop-up repeated your bills.',
    what: [
      'The daily pop-up is gone. Bills show in Needs attention from 3 days before they’re due.',
      'This week now shows your total against your weekly budget, with the average per day.',
      'If you hide the Emergency fund, Streak or Month card, its reminders move to Needs attention.',
    ],
  },
  {
    date: '2026-12-23', kind: 'better', title: 'A clearer FIRE plan',
    why: 'The FIRE plan looked different from the rest of Wealth, and it was easy to lose your place on a long page.',
    what: [
      'It now matches Net Worth, and the bar at the top highlights the section you’re in.',
      'The guide to what’s actual, projected or assumed is in “How this works, and its limits”.',
    ],
  },
  {
    date: '2026-12-23', kind: 'fixed', title: 'Editing loans and scanning bills',
    why: 'Editing a loan from Transactions used a different form from Borrowings, and adding a scanned bill that looked like a duplicate could close the scanner instead.',
    what: [
      'Edit on a lent or borrowed transaction opens that record on Borrowings.',
      'Add Anyway on a scanned bill carries on to the add form.',
      'Emergency fund cover always averages 3 months of spending, even when you look back.',
    ],
  },
  {
    date: '2026-12-23', kind: 'new', title: 'The cat pays attention',
    why: 'In the Cat theme the cat mostly sat there looking nice. Now it notices things and celebrates with you.',
    what: [
      'Overview gets a “The cat noticed” card, with things like a category running lower than last month or a goal that’s nearly there. You can hide it in Settings under Appearance.',
      'The streak card now opens a calendar with a paw on every day you logged, and tapping the cat makes it purr.',
      'It celebrates when money owed is fully paid back, a goal is reached, or a month ends under budget.',
      'Make a picture of your streak, savings or budget to share. It never shows amounts.',
    ],
  },
  {
    date: '2026-12-23', kind: 'new', title: 'Outfits for the cat',
    why: 'A streak badge was nice to earn, but there was nothing to do with it afterwards.',
    what: [
      'In the Cat theme, each of the 10 streak badges unlocks an outfit, from a leaf sprout at 3 days to a golden laurel at 365.',
      'Pick one in Settings under Achievements. Badges you already have count, and outfits stay yours if a streak ends.',
    ],
  },
  {
    date: '2026-12-23', kind: 'better', title: 'Look back at any month',
    why: 'The month switcher stopped five months back, so older months were out of reach.',
    what: [
      'Overview, Planning and Transactions now go back to your very first transaction.',
      'Tap the month’s name to pick one from a list, or jump back to this month.',
    ],
  },
  {
    date: '2026-12-23', kind: 'better', title: 'Your Market watchlist on every device',
    why: 'Stocks and funds you watched were saved in one browser only, so your phone and laptop showed different lists.',
    what: [
      'Add, remove or hide something on Market and your other devices follow.',
      'The lists you already have on each device are joined together, so nothing is lost.',
    ],
  },
  {
    date: '2026-12-23', kind: 'better', title: 'AI chat knows what you can really spend',
    why: 'Asked what you could spend, it only took spending away from income, and missed bills, savings and money left over from earlier months.',
    what: [
      'It now answers with the same free cash, bills and budgets you see in the app.',
      'It knows your last few months, projects, and what is still waiting in Scribbles.',
      'When it can’t see something, like your investments, it says so and names the page that has it.',
    ],
  },
  {
    date: '2026-12-23', kind: 'fixed', title: 'Bill scanning works again, and reads better',
    why: 'The free service that read your bills shut down, so every scan failed.',
    what: [
      'Scans now take a few seconds, and there are backups if one service is busy.',
      'It picks the amount you actually paid, after tax and discounts, instead of a subtotal.',
      'If the scanner is busy it says so and can retry the same photo.',
    ],
  },
  {
    date: '2026-12-22', kind: 'better', title: 'A privacy policy that tells you everything',
    why: 'The old policy left things out and made some features sound more optional than they were.',
    what: [
      'It now lists everything Growwly stores and every outside service it uses.',
      'You can turn off AI category suggestions in Settings, under Data & privacy.',
      'Deleting your account now removes your data and your login in one go, however long ago you signed in.',
    ],
  },
  {
    date: '2026-12-22', kind: 'new', title: 'Category rules',
    why: 'Fixing the same shop’s category every week gets old.',
    what: [
      'Tell Growwly once that “swiggy” is always Food & Dining, and it remembers.',
      'Correct a category while adding a transaction to make a rule on the spot, or manage them in Settings, under Money setup.',
      'Rules also work on scanned bills, scribbles and the iPhone shortcut, and can tidy up older transactions.',
    ],
  },
  {
    date: '2026-12-22', kind: 'better', title: 'Pages that update by themselves',
    why: 'Adding something on your phone should not mean refreshing your laptop.',
    what: [
      'Every page now updates when something changes, on this device or another.',
      'If your data can’t be loaded, the app says so instead of looking empty.',
      'Signing out deletes the financial records kept on the device.',
    ],
  },
  {
    date: '2026-12-22', kind: 'new', title: 'Cat theme',
    why: 'Money apps can be a bit serious.',
    what: [
      'Pick Cat beside the accent colours in Settings for warm colours, rounded letters and a ginger cat.',
      'The cat reacts to your numbers: relaxed when things are fine, nervous when they are not.',
    ],
  },
  {
    date: '2026-12-22', kind: 'fixed', title: 'Refunds that went missing',
    why: 'Typing a refund and pressing Update closed the sheet without saving the refund.',
    what: ['One button now saves both, and says exactly what it will do.'],
  },
  {
    date: '2026-12-21', kind: 'better', title: 'EPF that matches your passbook',
    why: 'Estimated interest made the balance drift away from the real one.',
    what: [
      'Growwly now shows exactly the balance you enter.',
      'After a month it reminds you to update it.',
    ],
  },
  {
    date: '2026-12-10', kind: 'new', title: 'Plans',
    why: 'Things you are thinking of buying or doing had nowhere to live until you paid for them.',
    what: [
      'Plan something to buy, something to do, a trip or a group of items, under Planning.',
      'Compare options, set a target price, and keep track of bookings and part payments.',
      'Steps can have dates, and a list of online orders can be pasted in.',
      'Your old tasks moved here.',
    ],
  },
  {
    date: '2026-12-10', kind: 'new', title: 'See your wealth grow',
    why: 'One net worth figure can’t tell you whether you are getting anywhere.',
    what: [
      'Open Growth over time on Net Worth for a chart from one week to all time.',
      'Look at everything together, one type such as gold, or a single holding.',
    ],
  },
  {
    date: '2026-12-08', kind: 'better', title: 'Planning, with the answer first',
    why: 'You had to read several cards to find out whether the month was going well.',
    what: [
      'The page opens with a plain answer, what is left to spend and how much that is per day.',
      'Budgets that need a look are listed first, and tapping any budget edits it.',
    ],
  },
  {
    date: '2026-12-07', kind: 'fixed', title: 'Emergency fund balance',
    why: 'Deleting a top-up didn’t take it off the balance, so the fund could look bigger than it was.',
    what: [
      'Deleting or editing a top-up or withdrawal now moves the balance with it.',
      'If yours had already drifted, use Correct balance to set it right.',
    ],
  },
  {
    date: '2026-12-02', kind: 'new', title: 'Scribbles',
    why: 'On a trip there is no time to fill in a form for every tea and taxi.',
    what: [
      'Jot down an amount and who paid, and log it properly later.',
      'Each pad shows who paid what and who owes whom, with the fewest payments to settle up.',
      'Scribbles stay out of your budgets until you log them.',
    ],
  },
  {
    date: '2026-12-02', kind: 'new', title: 'News about what you own',
    why: 'General market news is mostly about things you don’t hold.',
    what: [
      'For you follows your stocks and fund houses, plus topics like EPF and gold.',
      'You can switch to markets, funds, gold, economy, global or IPO news instead.',
    ],
  },
  {
    date: '2026-12-02', kind: 'better', title: 'Backups that hold everything',
    why: 'The backup file used to leave out goals, bills, investments and more.',
    what: ['Export and restore now cover all your records. Older backup files still work.'],
  },
  {
    date: '2026-12-02', kind: 'new', title: 'Planned savings in Upcoming',
    why: 'A SIP is as much a commitment as a bill, but only bills were listed.',
    what: ['Add a SIP, RD or deposit with its date. Logging it counts as saving, not spending.'],
  },
  {
    date: '2026-11-24', kind: 'new', title: 'Subscriptions',
    why: 'Small renewals and forgotten free trials add up quietly.',
    what: [
      'See every subscription, its next renewal and what they cost you a month and a year.',
      'Free trials are flagged in the three days before the first charge.',
      'Growwly spots likely subscriptions in your expenses so you can track them in one tap.',
    ],
  },
  {
    date: '2026-11-21', kind: 'new', title: 'Pay back your emergency fund',
    why: 'Money taken from the emergency fund is easy to forget once the emergency is over.',
    what: ['Withdrawals now show as owed back to the fund until you repay them, with a suggested amount.'],
  },
  {
    date: '2026-11-19', kind: 'better', title: 'A new look on every page',
    why: 'Pages had grown one at a time and no longer felt like one app.',
    what: [
      'Overview, Transactions, Net Worth, Upcoming, Goals, Market, Borrowings, Settings and sign-in were redesigned during November.',
      'Each one starts with the answer you came for, with the details a tap away.',
      'Amounts start hidden when the app opens, and one eye button shows them everywhere.',
    ],
  },
  {
    date: '2026-11-12', kind: 'better', title: 'Faster to add a transaction',
    why: 'You do this several times a day, so every extra tap counts.',
    what: [
      'The amount comes first, with a keypad on phones and your most-used categories in reach.',
      'On a computer, press N on any page.',
    ],
  },
  {
    date: '2026-11-04', kind: 'new', title: 'FIRE planner',
    why: '“When could I stop working?” deserves a better answer than a guess.',
    what: ['See when you could retire from your own numbers, and try out different scenarios.'],
  },
  {
    date: '2026-11-04', kind: 'new', title: 'Fuel and mileage',
    why: 'A fuel bill alone doesn’t tell you how your vehicle is doing.',
    what: ['Add litres and the odometer reading to a fill-up to see mileage for each vehicle.'],
  },
  {
    date: '2026-10-05', kind: 'better', title: 'Budgets grouped by need',
    why: 'A long list of categories hides whether the balance is right.',
    what: [
      'Budgets are grouped into Needs, Wants and Savings.',
      'Each one shows whether you are spending faster than the month is passing.',
    ],
  },
  {
    date: '2026-10-01', kind: 'new', title: 'Gold, EPF, PPF and NPS in Net Worth',
    why: 'For many of us most savings sit outside stocks and mutual funds.',
    what: [
      'Track them beside everything else, with live prices for gold and NPS.',
      'Link savings to a holding so the same rupee is never counted twice.',
    ],
  },
  {
    date: '2026-09-25', kind: 'new', title: 'Spending Breakdown',
    why: 'Knowing the total doesn’t tell you where the money went.',
    what: ['See the month category by category, and which ones went up or down.'],
  },
  {
    date: '2026-09-23', kind: 'new', title: 'iPhone Quick Add',
    why: 'The best time to log a spend is right after paying.',
    what: ['Set up a shortcut and tap the back of your iPhone to add an expense without opening the app.'],
  },
  {
    date: '2026-08-20', kind: 'new', title: 'Refunds',
    why: 'A returned order isn’t income, and it shouldn’t stay as spending either.',
    what: ['Log a refund against the original expense and your totals work themselves out.'],
  },
  {
    date: '2026-08-17', kind: 'new', title: 'Bill scanner',
    why: 'Typing out a receipt is slow.',
    what: ['Take a photo of a bill or share a payment screenshot, check the details and save.'],
  },
  {
    date: '2026-08-14', kind: 'new', title: 'Tags',
    why: 'A festival or a trip cuts across many categories.',
    what: ['Add your own labels to transactions and see what each one cost in total.'],
  },
  {
    date: '2026-07-10', kind: 'better', title: 'Borrowings by person',
    why: 'You think about what a friend owes you, not about separate records.',
    what: ['Save people, see one balance for each of them, and record repayments against it.'],
  },
  {
    date: '2026-07-06', kind: 'new', title: 'AI chat',
    why: 'Sometimes it is easier to ask than to look.',
    what: ['Ask about your spending in your own words, or log a transaction by typing it. Nothing is saved until you confirm.'],
  },
  {
    date: '2026-06-15', kind: 'new', title: 'Safe to Spend',
    why: 'A bank balance doesn’t know about the bills still to come.',
    what: ['See what you can spend now and still get through to your next salary.'],
  },
  {
    date: '2026-06-03', kind: 'new', title: 'Months that start on payday',
    why: 'Your month begins when the salary arrives, not on the 1st.',
    what: ['Set your salary cycle and totals follow it.'],
  },
  {
    date: '2026-05-27', kind: 'new', title: 'Upcoming bills and daily reminders',
    why: 'Bills are easier to handle when you see them coming.',
    what: [
      'List known expenses and expected income with their dates.',
      'Turn on a daily reminder to log your spending.',
    ],
  },
  {
    date: '2026-05-22', kind: 'new', title: 'Hello, Growwly',
    why: 'We wanted one calm place for everyday money, built for how India earns and spends.',
    what: ['Transactions, budgets and savings goals, on your phone and computer.'],
  },
]

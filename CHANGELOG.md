# QS CRM — changelog

Generated from the CHANGELOG in `index.html` by `node scripts/version.mjs changelog`. Do not edit by hand.

## v5.54.3 — 2026-12-31

- Fixes for ten errors that a third outside review found in the FM store and the OCCM pages, and five small ones. No recorded claim, stock move or OCCM changes.
- FM store, project stores: a receipt, a delivery, a stock count or a transfer is no longer taken out when later issues used its stock or its price. The message says to undo those issues first. Before, the average cost could go below 0, and one delivery with two lines of the same item could leave fewer than 0 in the store.
- Stock count: a unit cost below 0 is refused.
- Undoing a transfer checks the store it went to as well, so a project that is archived keeps its stock.
- OCCM: the daywork locks on approval, like the total, the deduction and the net cost. An admin can still correct it.
- OCCM: a proposal with daywork only can be submitted and goes through approval, work order and CPC.
- The margin of an OCCM is now called Proposal margin on the register, the card, the pricing and the Excel files. It is the value of the proposal less the net cost, and stays the same after the final total.
- OCCM register in Excel: two columns, Value of the proposal and Value to claim. Before, there was one, and it left out the final total.
- OCCM cost proposal in Excel: the formulas round each line and the deduction as the CRM does, so the totals are the same to the cent after Excel calculates again. A proposal with daywork only has no formula that refers to itself.
- SSOR Check sheet: the margin is the claim value less the net cost, as on the screen, with a row for rounding and for items that have no net cost yet.
- Compare with now: two items with the same item number and wording are both compared. No percentage shows when the total is 0.
- OCCM programme: a new activity code is changed in every After field, whatever separates the codes. Read-only accounts are not asked to save when they only show the dates.
- Purchase by receipt: the message shows the total of the receipt just recorded, also when its date is earlier.

## v5.54.2 — 2026-12-31

- Fixes for nine errors that a second outside review found in the FM claims, the claim workbook and OCCM pricing. No recorded claim, payment or OCCM changes.
- Past claims: loading one claim workbook with a bill unticked no longer deletes the item amounts of its other bills. Only the bills ticked are replaced.
- Loading a workbook: a bill ticked that has no item to load keeps the lines it has in the CRM, and the screen names it. Before, its lines were deleted with no message.
- Claim workbook and Summary Bill print: the LADs of a building that is not in the claim have their own row on the Summary Bill, so the Cover Letter stays right when Excel calculates again.
- Check tab: the same work request twice on one claim is named, with the LAD deducted too much. On the same item it is an error, on two items it is something to check. When the list is imported again, each row keeps its own building.
- Loading a workbook: an item listed for one month of a two-month bill gets no made-up vacant month, and part of an instalment counts as that part, not as a whole one.
- Check tab: an amount typed with no quantity is compared with the visit record too.
- The workbook check is kept on a draft or returned claim only. On a claim that went out the result is shown, and the check made before it was sent stays.
- Lines tab: done filled with required left blank is refused, because it claimed 100%.
- OCCM pricing: when the costs or all the items are taken out, the total, daywork and net cost that came from the pricing are taken off the register. What you typed in the register stays. Building, scope and deduction are saved before the first item is priced, and a quantity below 0 is refused.

## v5.54.1 — 2026-12-31

- Fixes for ten errors that an outside review found in the FM claims. No recorded claim, payment or OCCM changes.
- Lines of a claim: an entry that is not a number (3o, B$ 450) is refused with a message and the saved value stays. Before, it became blank, and a blank Done claims 100%. A % sign in “% this month” is accepted.
- AttachmentA, the claim workbook and the workbook check: Previous counts the earlier claims sent to the client, returned ones included, and leaves out drafts. The Check tab and a message name a draft that is left out. Instalments claimed before the CRM are in it, and an amount typed without a quantity shows its quantity.
- Returning a certified claim, or putting it back to draft, shows its TAFIS date first and keeps the certificate, the amount and the TAFIS date in the claim’s History. When a past claim is deleted, they go to the activity log.
- Unsaved lines, notes, document ticks and buildings stay when something else on the claim is saved. Close, × and Esc ask first, and a claim is not submitted while changes are unsaved.
- Importing a work request list again keeps the building, the note and the waiver of each work request with the same number, and names the ones that would be removed.
- Claim workbook check: the words “BRUNEI DOLLARS … AND … CENTS ONLY” are read correctly. Words that are not clear are reported, not guessed.
- Instalments: two months on one claim end at the exact balance, and 0 instalments claims nothing. A lump sum above 100%, an amount above the BQ amount, and done above required are refused. LADs by priority with 0 days given no longer charge a request finished the same day.
- Messages now show in front of an open window. On the phone they were hidden behind it.

## v5.54.0 — 2026-12-31

- FM › OCCM › Follow-up letter: a letter on the ARZA letterhead with the OCCMs that wait for the client’s approval and the completed ones that wait for a CPC, with the days each one waits.
- Set the number of days, untick what should stay out, change the opening paragraph, and show or hide the values. The address and the attention line are kept on this device for the next letter.
- It prints or saves as PDF. The app sends nothing.

## v5.53.0 — 2026-12-31

- Search everything: the magnifier in the header, or press / or Ctrl+K. One box finds tenders, projects, FM contracts, OCCMs, FM claims, work orders, RFQs, suppliers, ASOR prices, documents, site records and the pages of the menu.
- Type any words, in any order: a number, a title, a place, a contact or a phone number. The exact number comes first. Enter opens it.
- An empty box shows the last eight things you opened on this device.
- Each account finds only what it may open, and the results show no amounts.

## v5.52.0 — 2026-12-31

- Suppliers become Verified by themselves when ASOR holds a quote of them or an order was issued to them. The reason is written on the card, for example 3 quotes in ASOR, the last of 12 Nov 2026.
- The match is by name, without Sdn Bhd, Co. or Ltd, or by an alias. Two suppliers with the same name are left to you. Failed, blacklisted, and what you set by hand stay as they are.
- A contact has its own mark now: Answers. It is set when the contact replies to an RFQ, or when you press It answered and say how. A verified company alone does not mean that its email or number works.
- Suppliers has a card and a filter for contacts that answer. The send list of an RFQ puts them first among equal suppliers.

## v5.51.0 — 2026-12-31

- Load the priced BQs of several tenders at once: BQ Library or Reports › Rate compare › Load priced BQs. Pick many workbooks together; the app finds the tender of each file by its reference, its number in the file name, or its title.
- A list shows the lines, the BQ total beside our sum in the register, and what to check. Only the files you tick are loaded, and nothing is saved before you press Load.
- Our sum in the register stays as it is when there is one. A locked BQ, and a BQ with rationalized revisions, is never replaced. A file with no rates is refused.
- More priced tenders give Rate compare, the BQ checks and the bid pages more past rates to work with.

## v5.50.0 — 2026-12-31

- New page FM › Manpower & visits › PPM schedule: the planned maintenance of the contract. The app reads the frequency from the BQ (20 times in 60 months = every quarter, 5 times = once a year) and sets out the rounds of each contract year.
- By month: what is late, failed or due, with Record as done for many items at once. It writes to the Visit record, so the claim check and the schedule use the same job sheets.
- Whole year: a 12-month grid. Print the programme for the client, print the month’s checklist per building for the team, or take both to Excel.
- Change plan: another first month, frequency or team, or leave an item out. Add an item: plan work that the BQ pays monthly.
- The bell warns about late and failed rounds once the plan of any item has been set. No amounts are shown and no claim is changed.

## v5.49.0 — 2026-12-31

- The ASOR pages, the ASOR health card on the Dashboard and the bell answer much faster. The health card had run out of time on the live app (8 seconds) when it was opened several times in a row; each past wording is now compared once instead of at every line.
- The check of who may do what, which every page runs many times, is about a hundred times faster. The rules themselves are the same.
- Reports › Rate compare is ready for whole tenders being loaded.
- The menu fits screens from 985 to 1,440 px wide, on every page. On a small laptop the account button was cut off.
- Documents is also in the menu of the ASOR and Estimate Engine pages.

## v5.48.0 — 2026-12-30

- New tab Site records on every project: the site diary and one register each for RFIs, site instructions, submittals, inspections, non-conformances, permits to work, incidents, toolbox talks, transmittals and letters. It is OFF until the admin turns it on in Admin Settings › Connections, so nothing changes for the team before management agrees.
- Site diary: weather, rain hours, work done, plant, time lost by cause with the men affected, instructions, visitors, safety and photo links. Manpower, progress, deliveries and records of the day fill in by themselves. The project manager or QS signs the day, and then it is closed. What is written without a signal stays on the phone.
- Time lost by cause and rain hours by month, with an Excel list, as support for an extension of time.
- Each register gives its own number, a due date and a history. Late ones show in the bell. An RFI or a site instruction becomes a draft variation in one press.
- Inspections and permits have starter checklists to change to the project’s specification. Submittals and inspections keep their revisions.
- Drawings: who was sent which revision, and who still holds an old one.
- Every record and the diary print as a form with the letterhead.

## v5.47.0 — 2026-12-30

- Works › Quantities has a new page, Measure on site, made for a phone. Level, room and date stay while you go from item to item. Enter several rows of Nos × L × W × H at once, copy a row, or mark it as a deduction. The running total shows against the contract quantity.
- No signal on site: the rows stay on the phone and go out when the connection is back. A row sent twice is saved once.
- Sheet to sign: prints every measurement with its sizes, by item and place, with room for our signature and the client’s.
- Check before sending (Estimate Engine) now also reads the client’s BQ by fixed rules: no unit, no quantity, a unit that does not suit the work, a missing grade, size, thickness or number of coats, open-ended lump sums and repeated lines. Copy as questions gives a numbered list for the tender clarifications.
- It also compares our own rates: the same work at two rates, a bigger size at a lower rate, zero rates, provisional sums, and the lines that carry 10% or more of the tender.
- The comparison with past rates in that check now includes the tendered BQs already in the CRM.

## v5.46.0 — 2026-12-31

- New page Documents: one register for tender, project and company documents (letters of award, bonds, insurance, licences, drawings, letters, minutes). Each has its number, title, revisions, a link to the file in Google Drive and, where it applies, the date it runs out.
- Documents that ran out or run out within 30 days show in the bell, so a bond or licence is renewed in time.
- A new revision keeps the old ones, marked superseded. A document that no longer counts is marked void and stays in the register.
- Every project has a Documents tab with its own documents. Project engineers see and add documents of their own projects; those marked Shows amounts stay hidden from them. Company papers are for the admin, QS and Management.
- QS and admin can upload a file straight to the Drive folder of the tender; everyone else pastes the link.
- Database: two new private tables (docs, doc_revs) and functions crm_docs, crm_docsave, crm_docset, crm_docalerts; the bell also reads the expiry dates. No Code.gs change.

## v5.45.0 — 2026-12-31

- New page Reports › Rate compare: every line of a tender beside our rates for the same work in other tenders, by date and client, with the lowest, highest and middle rate. Lines more than 20% above or below are flagged; the limit is yours to change. Same work means the same unit, sizes and kind of work; lump sums are left out.
- Price indexes: type in a yearly % or published index figures, each with its source, and older rates are shown at today’s prices. The app has no figures of its own and never fills one in.
- Estimate Engine: a line now shows the same work in other tenders. A button types the middle rate in the Rate box; it counts only when you press Use rate.
- The page names the submitted tenders that have no priced BQ in the app, because their rates cannot be compared.
- Database: two new tables (rate_series, rate_points) and functions crm_bench, crm_rateidx, crm_rateidxsave. No rate, claim or BQ is changed. No Code.gs change.

## v5.44.0 — 2026-12-31

- Estimate Engine: new button Client file, for what goes out of the office. These files hold our rates and amounts only; net cost, build-ups, suppliers and margin are not in them.
- Fill the client’s own Excel file: choose their blank BQ and only the rate and amount cells are filled. Their layout, logo, print set-up and formulas stay as they are. You see first how many lines match, the total against our estimate, lines missing on either side, different quantities or units, and the page, bill and summary totals it will fill.
- Clean client copy, for a BQ that came as a PDF: the same bills, pages and items in a plain layout, with page totals, bill totals, a summary and a place to sign.
- Flat list for CostX: code, item ID, description, quantity, unit, with or without our rates.
- Loading a blank BQ now also reads client files with other sheet names (Bill 2 Substructure) and other column names (Ref., Particulars, Quantity, Unit Rate, Total).
- No database change and no Code.gs change.

## v5.43.1 — 2026-12-31

- Phone dashboard: Needs action is now one line with the count, like the other cards. Tap it to see the first 6 items, then Show all; tap again to fold it.
- Phone: the bell list has its own Close button, stays shorter than the screen, and closes when you tap the dimmed area beside it. Before, a tap beside the list did nothing on an iPhone. The account menu closes the same way.
- No database change and no Code.gs change. Computers and tablets look the same as before.

## v5.43.0 — 2026-12-29

- New Report tab at the right edge of every page, ASOR and the Estimate Engine included (admin only). Say what went wrong, press Capture screen, paste or add up to 4 screenshots, and send. The page, the version, your device and the last error messages go along by themselves.
- Open problems in the same panel: the list of what is still to fix. Copy the list for Claude puts all of it on the clipboard. Mark resolved takes a report off the list; it stays under Resolved, where you can reopen it.
- After a release that fixes a report, the report is closed in the database with the version that fixed it. Screenshots of resolved reports are deleted after 30 days to save space.
- Drag the tab up or down when it covers something.
- Database: two new private tables (bug_reports, bug_shots) and five functions (crm_buglist, crm_bugsave, crm_bugshot, crm_bugset, crm_bugfixed). No Code.gs change.

## v5.42.1 — 2026-12-29

- Estimate Engine: the search of the MOE and MINDEF schedules is about twice as fast, so Class rule and Find suggestions stay well inside the time limit of the database. The matches and rates are the same as before.
- Database: one new column (sor_words) on sor_items and on client_sor, filled by itself. No Code.gs change.

## v5.42.0 — 2026-12-29

- Estimate Engine: new button Class rule, for tenders of every client. Conf. A or B keeps the ASOR rate. Conf. C takes the SOR rate + 10% to 20% when our rate is lower than the SOR; when it is equal or higher, the ASOR rate stays. A line with no ASOR rate takes the SOR rate + 10% to 20%; with no SOR item either, it is listed to build up and quote.
- You see the result first: every line it changes with both rates, and the total with and without the uplift. Nothing is saved until you press Apply. Rates you picked or typed yourself are not touched, and you can run it again after classes or prices change.
- The uplift starts at 10%. Above 10% needs a written market reason, 20% is the limit, and one line can have its own uplift. 0 = the SOR as it is.
- MINDEF rates are now suggested beside the MOE rates. The client’s own schedule comes first, then MOE, then MINDEF. Only the same work, numbers and unit counts as a firm match; loose matches are listed and change nothing. Whole-dollar SOR rates under B$10 are never used, and you can mark other SOR rates as doubtful.
- Priced BQ (Excel): the source of each rate in the internal columns, a list of the lines at a SOR rate, and the tender sum without the uplift. Also fixed: the prelims total showed an error when there were no prelims.
- This replaces the SSOR rule of 16 December and its tick box. Submitted and locked tenders do not change.
- Database: one new table (sor_doubt), new columns on est and est_lines, two new functions (crm_estrule, crm_sordoubt). No Code.gs change.

## v5.41.0 — 2026-12-29

- ASOR › MINDEF and JKR: new button Import from Excel, for accounts that may change the Rate Library. It shows the items and rates found per section first, and names every row that must be fixed. Nothing is loaded until you press Load.
- An item can have several rates, for example by pipe size, or Supplied and Fixed / Fixing Only / Add if Fixing in Repair. They are listed under the item, each with its heading from the book. Search reads these headings too.
- A new file replaces the whole schedule of that client, only after you tick Replace. Each import is in the activity log.
- MOE stays as it is: it reads the rates of FM › Schedule of rates. The Estimate Engine still suggests MOE rates only, not MINDEF or JKR.
- Database: one new table (client_sor) and one new function (crm_prclientimport); crm_prclient also reads the new table. No Code.gs change.

## v5.40.1 — 2026-12-29

- ASOR › MOE: the button could do nothing after an update, because the browser still used its saved copy of the older page script. Every page now asks for the scripts and styles of its own version, so an update shows at once.
- No change to rates or to the database. No Code.gs change.

## v5.40.0 — 2026-12-28

- ASOR: three new buttons at the top right, MOE, MINDEF and JKR, for the schedules of rates of these clients. They are on the Rate Library and the Estimate Engine pages.
- MOE shows the MOE SSOR: search by item no., page or description, pick a section, rates in B$ before any contract deduction. It reads the same rates as FM › Schedule of rates, so there is one copy: an import there updates both. FM › Schedule of rates stays as it is.
- MINDEF and JKR are ready but empty until their schedules are loaded.
- Everyone who may open the Rate Library can read these pages. Nothing can be changed there.
- Database: one new read-only function (crm_prclient), no new table. No Code.gs change.

## v5.39.0 — 2026-12-28

- RFQ for a tender: when the RFQ has a tender number (ARZA no. T.., e.g. T29), the email, both WhatsApp messages and the RFQ PDF now say that ARZA is tendering for the project, that the request is for tender pricing only and is not an order, and that scope and quantities will be confirmed before any order if the project is awarded.
- New RFQ field "Note to suppliers": a line you write for the supplier (for example "please also price 6 m, 12 m and 18 m piles"). It goes in the email, the WhatsApp messages and the RFQ PDF. Notes stays internal as before.
- Database: one new column (rfqs.supplier_note), saved by the RFQ form. No Code.gs change.

## v5.38.0 — 2026-12-27

- Phone view, every page: the page keeps its size on an iPhone, so the header no longer slides under the clock and nothing is cut at the right. All fields use larger text, because an iPhone zooms the page in on small ones and stays zoomed. Pinch zoom is off on phones.
- Dashboard on a phone: Needs action comes first (reminders due, overdue, tenders closing; the first 6, then Show all). Every other card is one line with its main figures; tap it to open.
- Tables on a phone turn into cards: number and status on top, the title, then each figure under its column name, 50 at a time. This includes the tables you type in (claim lines, OCCM pricing, RFQ items, valuations). Tables of figures (5-year view, budget, month by month, quote comparison) keep their columns: swipe them sideways, the first column stays.
- Menu on a phone: one screen of buttons in two columns. Tool bars with many buttons keep the main one and put the others behind More. Forms and pop-ups fill the screen, one field a line.
- New RFQ on a phone: the form fields no longer lie on top of each other.
- Supplier map: zone buttons in one line on a phone, and place names stay clear of the zoom buttons.
- Rate Library and Estimate Engine on a phone: the same menu, field size and pop-ups, and the figures no longer run off the screen.
- Layout only: no change to the database, prices, claims or the store. Desktop and tablet pages look as before.

## v5.37.0 — 2026-12-27

- Suppliers page › Map: the suppliers on a map colored by sourcing zone, with the same colors as the zone chips (1 Brunei green, 2 Borneo blue, 3 MY/SG purple, 4 China / Vietnam orange, 5 Other countries grey). Press List to go back to the table.
- Each place shows how many suppliers it has. Press it to see their names, categories and contacts, with the Email, WhatsApp and Call buttons. Places close together share one marker and open up when pressed.
- The search, category, country, verification and status filters work on the map too. The zone buttons above it filter by zone and zoom to it.
- A supplier is placed by the town on its card, then by its address, never by a guess: a P.O. box, a delivery port or a road name does not count. The rest are under “town not set” for their country, with the reason and an Add the town button.
- Dashed markers are places where every supplier is still Unverified.
- The map is part of the app: no outside map service, and no supplier details leave QS CRM. Outlines: Natural Earth. Towns: GeoNames (CC BY 4.0).
- No database change. No Code.gs change.

## v5.36.0 — 2026-12-27

- RFQ › Add suppliers lists only suppliers of the material on the RFQ. First those that quoted it before, in ASOR or on an earlier RFQ, with the item and the date. Then those whose card says they sell it. A pile RFQ no longer shows fire alarm or cleaning firms.
- Each supplier shows why it is listed and, when the RFQ has several items, for which lines. A line that nobody sells is named at the top.
- Only suppliers of the material are ticked. Tick all categories to see everyone else; they stay unticked. When nobody matches, the list stays empty and points to Find more suppliers. The zones by urgency work as before.
- The same rule applies to Add next-best suppliers.
- Send list: email, WhatsApp and phone now come from the supplier card as it is today, preferred contact first. Correct the card and every open RFQ uses the new address. The status stays, and the history shows which address each email and WhatsApp was opened for.
- WhatsApp buttons open WhatsApp Web directly on a computer. On a phone they open the WhatsApp app as before.
- The WhatsApp message always lists the items with quantity and unit. It says the RFQ was emailed only when it was. A very long list is shortened to fit, and the message says where the full list is.
- Database: run by the Database workflow after merging (crm_supquoted and crm_supcontact new, crm_recj, crm_rfqclick and crm_supwrite changed, one column added). No Code.gs change.

## v5.35.0 — 2026-12-26

- RFQ page › Load price sheet: one Excel or CSV (the price-capture sheet, or a supplier’s own list) fills the quotes of the RFQ and ASOR in one go. Several suppliers can be in one file.
- You check it on screen first: which supplier, which RFQ line, the price per RFQ unit when the supplier uses another unit, the ASOR code and the change against the ASOR price. Lines are matched by ASOR code, then by wording and size; an unsure row is left for you to pick. Nothing is saved while a row needs attention.
- Freight and delivery rows go to the freight and delivery of the quotation, so the landed cost is right. Rows that are not on the RFQ go to ASOR only.
- A newer quotation from the same supplier becomes a new revision; the same sheet loaded twice saves nothing twice. A supplier not in the register can be added from the sheet (Unverified) and lands on the send list as Quoted.
- The two copies are linked: Accept on Rate proposals adopts the ASOR quote that came with the sheet, and Renewed changes the date on both.
- Blank sheet for this RFQ: the same columns with the items, units and codes of the RFQ filled in.
- Database: run by the Database workflow after merging (crm_rfqsheet new, crm_rateasor and crm_prcapture changed). No Code.gs change.

## v5.34.0 — 2026-12-26

- RFQ › comparison: one button, Use this price, replaces the recommendation, the approval pack, the award, the thank-you and regret messages and the delivery rating. No order is placed and no supplier is told. Reopen takes the choice back.
- New RFQ › Quotes needed: OCCM Non-SOR items need 3 valid quotes and warn you while there are fewer. Tenders and pricing jobs can go on with 1 or 2 and a note. Set by itself when the title, project or notes mention OCCM or Non-SOR.
- Rate proposals › Accept now updates ASOR, not the old masterlist sheet: every valid quote of the line is saved there and the chosen one becomes the price (Conf. A with 3 suppliers, B with 1 or 2). Undo puts the old price back unless it was changed since.
- A price per roll, bag or length never becomes a price per m or kg, and an EXW, FOB or CIF price with no freight typed is never accepted as an ASOR price.
- Item codes, the budget check and price changes on RFQs read ASOR instead of the masterlist sheet (pick the code from the list in New RFQ).
- RFQs page and bell: when a tender is won, its quotes that have expired or run out within 30 days are listed, with a ready email and WhatsApp to ask the supplier to confirm the price, and Renewed to record the new date.
- Comparison PDF (was the approval pack): shows the price in use, who chose it and the note. Excel stays. Savings in the KPI report and QS Performance are read from Use this price.
- Supplier card: Price used replaces Awards and Deliveries; reliability is how often the supplier answers.
- Fixed: the name of the quotation file was not saved with the quote.
- Database: run by the Database workflow after merging (RFQ award columns renamed, unused empty ones removed, crm_prcodes new). No Code.gs change.

## v5.33.0 — 2026-12-26

- RFQ is for price inquiry only: the supplier quote link, the marketplace post log, the purchase order made from an RFQ and the mailbox connection are removed
- RFQ emails, WhatsApp messages and reminders no longer mention an online quote. You type in the prices, or upload them
- Purchase orders of the main store, projects and FM work as before. They are made in Materials, not from an RFQ
- Admin Settings: the Mailbox card and the quote-link option are gone
- Database: run by the Database workflow after merging. The tables of the removed parts are deleted only when they are empty (they were, on 26 Dec). No Code.gs change.

## v5.32.0 — 2026-12-26

- RFQ › Suppliers › From ASOR brings the materials across: the items each supplier quoted in ASOR become its specialty and its material categories, which you check when you approve
- From ASOR lists only the suppliers that are not in the RFQ list yet, and leaves out fax numbers and unreadable phone numbers
- Suppliers: Found by has the choice ASOR, so editing a supplier that came from ASOR keeps it
- Database: run by the Database workflow after merging (crm_prsups changed). No Code.gs change.

## v5.31.1 — 2026-12-25

- FM claims, Collections, Valuation, Monthly pack, Works dashboard and the Dashboard stay fast when years of claims have item lines. With 48 made-up claims of 1,100 items, Valuation, Collections and the Monthly pack took 13 to 23 seconds and would have failed; they now open within a second. The amounts are the same
- ASOR › Capture: a sheet of 500 rows is matched in about half the time, with the same suggestions
- FM › Monthly pack: a contract that has not started yet opens on the present month instead of an error

## v5.31.0 — 2026-12-25

- FM › Valuation & reports › Monthly pack: one report for management on the claims, collections, budget against actual and OCCMs of a month
- It opens with a list of what needs attention: claims past their alert days, claims returned, bills and spending heads more than 5% off the budget, OCCMs waiting 30 days or more, and works past their end date
- You add a short summary and the decisions you need from management. Issue keeps a copy of the figures, so later changes do not alter the report
- Print or save as PDF with your letterhead, or export to Excel with five sheets
- The weekly QS FM report is now called Weekly report on the tab, next to the monthly pack

## v5.30.0 — 2026-12-25

- OCCM › Method statement & programme: from the priced items, QS CRM proposes the activities in site order, with days from the labour in your build-ups, the daywork hours or your ASOR outputs. Every line can be changed
- The time for completion is the higher of 30 days or the estimated duration, with Friday and Sunday or your choice of rest days and the public holidays left out. Save can write it into the proposal’s timeline
- The programme warns when a priced item has no activity, when an activity is not in the pricing any more, and when days rest on an allowance
- The method statement is written in ten sections you can edit (scope, sequence, manpower, materials, safety, building users, quality, waste and more). Sections you have not edited follow the programme
- Print or save as PDF with your letterhead, or export to Excel with bars and the TASK and TASKPRED sheets. No rates, costs or margins are shown. Each OCCM revision keeps its own programme

## v5.29.0 — 2026-12-25

- FM › Manpower & visits › Visit record: job sheets, attendance and inspections for each BQ item and place, with date, sheet number, who did it, pass or fail and a link to the scan. The whole FM team can record, project engineers too: the page shows no amounts
- Visit record: a page for the month shows every item with what is needed, what is on record and whether it is in order, not complete, failed or without a record. Places not under FM are left out. Quarterly, half-yearly and yearly items look back over their own period
- Visit record: load a list of job sheets or attendance from Excel (template included). Rows that cannot be used are listed with the reason, and a sheet that is already recorded is not counted twice
- FM claim check: an item that claims more than its visits or attendance, or whose last visit failed and was not passed again, is an error; for the bills you pick, a claimed item with no visit on record is a warning
- FM claims: Use the visit record on the Lines tab fills done and required of the monthly items from the record. You check them and save

## v5.28.0 — 2026-12-25

- FM claims: Load a claim workbook reads a claim prepared in Excel (Cover Letter, Summary of Claim, Summary Bills, AttachmentA) into the lines of a claim. It shows every bill first, with work rate, deductions and gross beside the figures in the workbook; nothing is saved until you press Load. A claim that is not in the CRM is started as a draft, a draft or returned claim gets the bills you tick replaced, and a claim that is already out is never changed
- FM claims: places deducted in full (vacant, not done) are read from the Summary Bills, so the work rate and the deduction stay as JPPE sees them. A bill over several months asks for the months. Rows not in the FM BQ, negative amounts and amounts above the rate are listed and not loaded
- FM claims: after loading, the same file is checked against the claim, and the work request list for the LADs can be loaded with it
- FM claims: loading the workbook of a past claim keeps its item amounts beside the recorded total; the total does not change
- FM claims: Claim workbook writes one Excel file in the submitted layout: Cover Letter, Summary of Claim, a Summary Bill for each bill and AttachmentA with the previous and to-date columns, page totals and collections, all linked with formulas and ready to print. The file is named Claim No. x - Rev x
- FM claims: a quarterly or serviced item (unit Lot) that is not done, or done in part, keeps its full rate as the work rate and shows the rest as a deduction, as on the submitted Summary Bills. The amount claimed does not change; tick Vacant for a place not done
- FM claims: the printed cover letter says TOTAL PAYABLE AMOUNT for the gross claim and writes the amount in words as on the submitted claims

## v5.27.0 — Dec 25, 2026

- Takeoff file: As-built and the project Quantities tab read a CSV or Excel list from CostX, PlanSwift, Bluebeam or another program. The app guesses the columns, you check them, and it remembers them
- Every takeoff name is put on a BQ item: by its reference, as in an earlier import, or typed by you. Similar items are only suggested. Names can be left out
- Units are cleaned (m², sq m, ea), feet and yards become metres, and quantities that are not plain numbers are listed instead of guessed
- The result is a measure set as before, so the comparison with the BQ, the reports and the valuations use it the same way. Use it on a tender to check the client’s quantities against your takeoff
- On screens up to 1360 px wide the menu bar no longer runs past the edge for long names

## v5.26.0 — Dec 25, 2026

- Reports has a Bid analysis tab: our rank and gap on every tender with a result or recorded bidders, win rate, average rank, and how far below the next price our winning bids were
- Competitors: how often we met each company, how often it was cheaper than us and by how much, its wins and the clients. The same company written in different ways counts once
- If our price had been lower: in how many lost bids a cut of 2.5% to 15% would have made us the lowest, on price alone
- Figures by client and by type of work, filters by client, type and year, print and Excel. Only recorded prices are used

## v5.25.0 — Dec 25, 2026

- Tenders have a Prepare tab: last day for queries, validity, bond, where and how to submit, and the next action with its date
- Go/No-Go: nine questions (registration, licences, capacity, cash, scope, site, commercial terms, chance to win, time) with our past results for that client and type beside them. The app says what the answers point to; you decide, with a reason for conditions and No-go, and it goes in the log
- Submission checklist of 15 items with who ticked each one and when. The app checks by itself that every BQ line has a price and that the BQ adds up to the tender sum
- Tenders page: the dates of the next 14 days in order. Dates to calendar saves a file with reminders 7, 3 and 1 day before closing for your phone or computer. Print gives the preparation sheet as a PDF
- Bell: site visit in 2 days, last day for queries in 3 days, no Go/No-Go decision 14 days before closing, open checklist items 5 days before closing, next action due

## v5.24.0 — Dec 25, 2026

- Works has a Dashboard tab: every project and term contract (FM too) on one row, with what needs attention: past completion, 5 points or more behind programme, cost performance below 0.90, money unpaid for over 60 days, work orders overdue, on hold, claims waiting over 30 days, warranty ending, final payment to record. Press a line to open the right tab
- Money owed by age, money with the client and retention held, for one project and for all; Excel export with the project list and the cost sheet
- Portfolio cost report (PDF): cost against budget with CPI and forecast, and the money to collect by age
- Monthly progress report (PDF) for a project: progress, work of the month, late activities, next month, manpower, variations, work orders and your remarks. Amounts are left out unless you include them
- Claim status (PDF) on the Claims tab of term contracts and FM: every claim with its dates, amounts, what is owed and for how many days
- QS Performance: KPI 5 compares the budget earned with the actual cost on live projects; Collections counts the payments recorded on claims and valuations, with the value log only for money not recorded there
- Bell: warranty ending within 30 days, and warranty over with the final payment not recorded

## v5.23.0 — Dec 25, 2026

- FM › Valuation & reports has a new page, Budget: one contract year with the income per bill and month, the OCCM allowance used and left, and ARZA’s own spending by head, next to what really happened.
- Make the budget starts from the BQ: every item in the months it is due (monthly, quarterly, half-yearly, yearly), less the places not under FM, plus the OCCM allowance. Every figure can be changed, then the budget is approved and locked.
- Actual income is read from the claims by month of work, and the OCCM allowance from the OCCM register. An OCCM counts in the contract year in which JPPE approved it.
- Spending comes from the FM store by itself: receipts and PO deliveries, sorted under petty cash, AC parts, consumables, fuel and transport, assets and tools, maintenance, salary or others. Salary, fuel and other payments outside the store are entered with + Spending. A new receipt can carry its head.
- Month by month, a running total, the split by government financial year (April to March), the contract balance after the year, and Excel.

## v5.22.0 — Dec 25, 2026

- FM › Claims has a new page, 5-year view: every BQ item by month with all claims together, in the layout of the 5 Year Claim - Attachment A workbook. A heading on the first item of a group, tendered amount = rate × quantity, one subtotal per page, one collection per bill, then LADs, other deductions, retention and the net.
- Each amount has the colour of its claim, and the columns after the months show this contract year, the years before, to date, % done and the balance of the BQ.
- Only what is not claimed: finished months with nothing claimed for a monthly item, and quarterly, half-yearly and yearly items that are due. Places not under FM are left out.
- Excel for one contract year or for all years so far, with formulas for the tendered amounts, subtotals, collections, summary and net, and a sheet that compares each claim with its items.
- Load past claims from a workbook: the amounts of your own 5-year workbook go onto the BQ items of the past claims. You see first which claims agree with their recorded total and which rows are not in the BQ. The claims and their totals never change.
- Once loaded, the past amounts are in the Previous column of AttachmentA, a new monthly claim leaves out what is already claimed, and the claim check finds an item claimed twice against a past claim.

## v5.21.0 — 25 Dec 2026

- FM › Claims: every claim has a Check tab. It lists what is wrong in plain words and what to do about it: a claim number or month that does not fit, an item claimed twice, above the BQ quantity, or too often for a half-yearly, yearly or quarterly item, work claimed at a place that is vacant or in its defects period, a deduction copied from the month before, the work request list of another month, a LAD charged twice, typed amounts and vacant lines without a reason, monthly items forgotten, and missing evidence.
- FM › Claims › Check a claim workbook: pick the Excel file that goes to JPPE. The cover, the amount in words, the Summary of Claim, the Summary Bills and AttachmentA are compared with each other, with the BQ and with the claim in the CRM. The file stays on your computer; only the findings are kept on the claim.
- Submitting a claim with check errors now needs a written reason, as missing documents already do. The reason is kept on the claim and in its history.
- FM › Set-up: Places not under FM (vacant, renovation, defects liability, handed back) with their dates. The check compares every claim line with them, and shows how many days can be claimed.
- The check only reads. It never changes an amount, a line or a bank detail.
- Database: run by the Database workflow after the merge (new table fm_out; fm_claims book_check, check_override; crm_fmcheck, crm_fmcheckbook, crm_fmout; crm_fmclaimstatus changed). No Code.gs change.

## v5.20.0 — 23 Dec 2026

- Estimate Engine: a BQ unit written m² or m³ was read as metres, so the right rate was refused and a rate per metre could be accepted. Fixed; lots, ton and lin.m are read too.
- Estimate Engine: Send to tendered BQ now asks for a written reason when prelims are in no rate, the price is below our cost, a build-up has an error, or a priced line has no quantity. The reason is kept in the log.
- ASOR: a rejected, superseded, non-compliant, ex-works or package quote can no longer become a price. An expired one needs a note. A price from a quote takes the date of the quote.
- ASOR: Conf. A now needs 3 different suppliers, and several quotes from one supplier count once. A grade the quotes do not support needs a note.
- ASOR: a quote in a foreign currency must have its exchange rate (S$ is 1 to 1).
- ASOR › Build-ups: the SSOR difference and its flag follow today’s rate. A build-up that uses another one with an error now shows it, and counts with the confidence of its parts.
- ASOR: the price list and the dashboard box load faster.
- Database: run by the Database workflow after the merge. No Code.gs change.

## v5.19.1 — 23 Dec 2026

- ASOR and Estimate Engine: the sign-in page now says ARZA SCHEDULE OF RATES (ASOR) instead of QS CRM.
- ASOR and Estimate Engine: a footer shows the date and time, always Brunei time.
- No database or Code.gs change.

## v5.19.0 — 23 Dec 2026

- ASOR and Estimate Engine: Forgot password? on the sign-in page sends a reset link to your email. Before, only the QS CRM sign-in page had it.
- Change password is now in the account menu (your name, top right) on every page: QS CRM, ASOR and Estimate Engine. It is one password for all of them.
- Fixed: a Pricing viewer who opened a reset link was sent to ASOR before the new password could be set. An expired reset link now says so.
- No database or Code.gs change.

## v5.18.1 — 23 Dec 2026

- Estimate Engine: a rate labelled PAST JOB, FIXED SIZE or COMPLETE SET is never accepted in bulk. You can still pick it yourself; the line then shows "past job total".
- Database: run by the Database workflow after the merge. No Code.gs change.

## v5.18.0 — 23 Dec 2026

- Estimate Engine: ASOR now remembers the rate you pick for a BQ description. The next time the same wording, numbers and unit come up, it is offered first as "Picked before", at today’s price. Accept earlier picks takes them in one go, only for exactly the same wording. Typed figures are not remembered, because they do not follow ASOR prices.
- Estimate Engine: Check before sending lists what to look at before a price goes out: rates below cost, units that differ, rates more than 30% away from our past tenders, old prices, expired quotes and prices from one supplier only, biggest value first. The same list shows in Send to tendered BQ; red lines need a tick before you can send.
- ASOR › Build-ups: three figures side by side: net cost (our floor), our usual rate, and the comparable SSOR rate. A winning rate takes the place of the SSOR once tender results are entered.
- Tenders › Bid result: a list for every bidder with price, rank and distance from the lowest. It starts empty.
- ASOR › Resources: Merge a duplicate moves its quotes and build-up lines into the item that stays and can be undone.
- Fixed: the Refresh list and Promote matched past tenders by code only. Many past workbooks used the same code for another item, so the ranking was wrong. The wording must now agree too.
- Database: run by the Database workflow after the merge. No Code.gs change.

## v5.17.0 — 22 Dec 2026

- Estimate Engine: Accept matches now takes a suggestion only when its unit is the same as the BQ line. The SSOR rule does the same.
- Estimate Engine: a material price has no labour in it, so it is no longer accepted in bulk unless the line says supply only. You can still pick it by hand; the line then shows "material only". A basis in another unit shows "unit differs".
- ASOR > Refresh list starts with a Price check: prices used in build-ups against the latest captured price of each supplier in the last 6 months, also when the quote is over 30 days old. It also points out similar items kept under another code.
- The Price check changes nothing by itself: a price moves only when you adopt it.

## v5.16.1 — 22 Dec 2026

- ASOR › Load: the page now takes only the full masterlist. A priced BQ, internal pricing or FM OCCM workbook is refused before it is read, so it cannot replace the library.
- The message says where the file belongs, with buttons to Past tenders (to keep a priced tender) and the Estimate Engine (to price one). Any other file without the Suppliers and ARZA SOR tabs is refused too.
- No database or Code.gs change.

## v5.16.0 — 22 Dec 2026

- BM Translator (separate app): the database now holds a shared list of team words and counts the AI translations. It uses the same sign-in as QS CRM; nothing changes on the QS CRM screens.
- Every active account may read and add team words. A word is changed or removed by the person who added it, a QS or the admin.
- AI translation limits: 40 a day per person, 600 a month for everyone together, 8,000 characters at a time (setting bm_ai). Only the counts are stored, never the text.
- New Supabase function bm-translate (supabase/functions). It is deployed separately and needs the secret ANTHROPIC_API_KEY.
- Database: run by the Database workflow after merging (new tables bm_words and bm_usage; new crm_bmlist, crm_bmsave, crm_bmdel, crm_bmuse). No Code.gs change.

## v5.15.0 — 22 Dec 2026

- ASOR › Quotes › Sort quotes (was Match them to resources): every quote without a code now comes with a proposal, and one Approve all button settles the whole list. A quote goes to an ASOR resource, a new resource, a package, or is kept as history only.
- Packages: the lines of one quotation from an overseas supplier (outside Brunei, Malaysia and Singapore) are grouped as one row in Quotes. Their parts are never used as a price reference, a best quote or an OCCM quote. A package can also be set or removed on the quote itself.
- ASOR › Capture: an item that was coded before gets its code by itself, and overseas packages are grouped on save. The sheet can also say New resource, Package or History only (why).
- New resources made from quotes can take a first price at the same time (3 or more quotes = median, 2 = higher, 1 = used). It is a tick box, off by default. Prices already in ASOR never change here.
- ASOR › Load: Replace everything keeps the resources, codes and packages settled on Sort quotes.
- Database: run by the Database workflow after merging (new crm_prsort; crm_prcapture, crm_prunlinked, crm_prwhy, crm_prlink, crm_primport, crm_health and crm_unit changed). No Code.gs change.

## v5.14.1 — 22 Dec 2026

- ASOR › Capture: checking a price sheet no longer stops with “canceling statement due to statement timeout”. The closest resources were searched again for every row; they are now found for all rows at once. A full sheet of 500 rows is checked in one go.
- ASOR › Quotes › Match them to resources: same change, so the list stays fast as more quotes are captured.
- Database: run by the Database workflow after merging (crm_prcapture and crm_prunlinked changed, crm_prmatchall replaces crm_prmatch). No Code.gs change.

## v5.14.0 — 22 Dec 2026

- FM › Claims is one screen, from draft to paid. Monthly claims and Certified claims & payments were two lists of the same money; each claim is now one row with its stage, gross, LADs, certified, paid, still to be paid and days.
- A certified monthly claim has a Payment tab: TAFIS upload, payments, retention and its release are recorded on the claim itself. Its reference on the payment-request letter stays FM-nn.
- OCCM / work order claims are in the same list, with their own button. Filters: to send, with the client, to be paid, paid, and the kind of claim. The first three tiles filter the list.
- The steps of each claim (draft, submitted, OIC verified, LADs agreed, certified, TAFIS, paid) show at the top of the claim. Past claims, documents, history, holds, prints and Collections work as before. No recorded figure is changed.
- Fixed: the main buttons in the claim and payment windows had unreadable text, and their boxes shrank to slivers on a phone.
- Export Excel has three sheets: all claims, the monthly claim steps, and the OCCM / work order lines.
- FM › Claims and the Contract page open faster on a contract with a long schedule of rates: the rates are loaded only where they are used.
- Database: run by the Database workflow after merging (crm_tc only). No Code.gs change.

## v5.13.0 — 22 Dec 2026

- FM and Works no longer overlap. The page of an FM contract in Works is merged into the FM page, and FM contracts are no longer in the Works list. Your contracts, BQ, SSOR, work orders, claims and stock are unchanged; only the screens moved.
- FM now has eight tabs: Contract (details, dates, team, status), OCCM & work orders, Claims (Monthly claims, Certified claims & payments, Collections), Inventory (Stock & purchases, Purchase orders & needs), Manpower, Schedule of rates, Valuation & reports, and Set-up.
- FM › Set-up is one page: approved BQ and its import, claim terms, alert days, contract terms, SLA table and recurring monthly items. The FM BQ & set-up window in Claims is gone.
- Project engineers can open FM for the contracts they are on: work orders, purchase orders & needs, and manpower only, with no amounts. OCCMs, claims, collections, rates and stock costs stay closed to them, also in the database.
- Works holds the tendered projects, plus any term contract that is not FM: a new Facility Management contract tick in Add term contract and Edit details decides where a term contract is listed. All existing term contracts are FM contracts. One with OCCMs, an FM BQ or FM claims stays in FM.
- New FM contracts are added from FM › Contract. Bell alerts, dashboard tiles and links that opened the old page now open the matching FM tab.
- Next step (separate release): Monthly claims and Certified claims & payments become one screen, from draft to paid.
- Database: run by the Database workflow after merging (projects.is_fm new; crm_fm, crm_fmneed, crm_fmdash, crm_addproject, crm_saveproject, crm_health changed). No Code.gs change.

## v5.12.0 — 22 Dec 2026

- Design release. No change to data, prices or calculations.
- ASOR and Estimate Engine on a phone: each row is now two short lines (description and price, then code, unit and status) and 50 rows load at a time with a Show more button. Tap a row for the rest.
- Phones: the search box comes first on Tenders and in ASOR, the figures sit in one strip that scrolls sideways, and the filters open from one Filters button that shows how many are on.
- ASOR and Estimate Engine have the same top bar as QS CRM: all menus you may open, the bell, the theme button and your account menu. The bell opens the notifications in QS CRM.
- ASOR: the 12 tabs are in three groups. Prices: Resources, Quotes, Suppliers, Refresh list, Capture. Rates: ARZA SOR, Build-ups, Outputs, Labour & Plant. History: Past tenders, Price log, Load.
- Figures have plain boxes. A colour now means action is needed: amber = to chase or decide, red = overdue or expired.
- Easier to read: darker Import button, supplier zone labels and badges, larger chart and Reports labels, and larger suggestion buttons on phones.
- No database or Code.gs change.

## v5.11.0 — 22 Dec 2026

- ASOR › Capture (new tab): load supplier prices from an Excel or CSV sheet. Every row is checked before saving: missing details, duplicates, units, exchange rate, validity and the change against the ASOR price (over 15% check, over 30% big change). Rows are saved as Logged quotes and new suppliers are added. No ASOR price changes until you adopt it.
- ASOR › Quotes › Match them to resources: quotes without a resource code are listed with their closest ASOR resources, so they can be used for pricing.
- ASOR: overseas prices marked Ex-Works, FOB, CIF or CFR are kept as quotes but no longer count as a best quote, because they are not landed on site.
- ASOR › Load: Replace everything keeps the quotes and suppliers captured in ASOR (numbered C-… and CS-…).
- RFQ › Suppliers › From ASOR: sends the ASOR suppliers to the review queue, with the usual duplicate and category checks, so they do not have to be typed again.
- Admin Settings › Set-up check (new tab): lists gaps in the data that weaken pricing, claims, reports or access, each with a link to where it is fixed.
- Database: run by the Database workflow after merging (new functions crm_prcapture, crm_prunlinked, crm_prlink, crm_prsups, crm_health; crm_prwhy and crm_primport changed). No Code.gs change.

## v5.10.0 — 22 Dec 2026

- Audit release. Estimate Engine: loading a blank BQ no longer fails when the BQ is long. Matching against the rate library and the 7,000 SSOR items ran past the database time limit of 8 seconds and the whole load was undone; it is now about 8 times faster and runs 40 lines at a time with a progress count.
- Estimate Engine: new Find suggestions button matches every line again with the library and SSOR as they are now. Nothing is priced by it.
- ASOR › Quotes: each quote that cannot be used now says why: no resource code, expired, rejected, non-compliant, no quote date, or priced in another unit.
- ASOR: a quote in another unit (for example per roll when the resource is per m) no longer counts as a valid quote and cannot be adopted as the price until its unit and price are converted.
- Faster: signing in makes 10 database calls instead of 19, and the bell takes its project, FM and ASOR alerts in one call instead of eight. If an alert source fails, the bell now says so instead of staying silent.
- ASOR and Estimate Engine: night theme (same Auto / Day / Night setting as QS CRM), wider pages, and on phones one row of tabs with tables that scroll inside their box.
- Database: run by the Database workflow after merging (new functions crm_bell, crm_prwhy, crm_prbestall; crm_estmatch, crm_esthints and crm_estload changed; one new index). No Code.gs change.

## v5.9.0 — 18 Dec 2026

- FM › OCCM tenders › Price this OCCM: Non-SOR items now take their quotes and prices from ASOR (the Rate Library) instead of typing them. In the Quotations panel, + Quotes from ASOR finds the library resource and lists all its quotes; valid ones are ticked, expired or rejected ones are not. Add ticked quotes copies them in with the library quote id.
- Star-rate build-up: + ASOR resource adds a library resource at its adopted price (or the best valid quote when none is adopted, marked as such) or a build-up at its net cost (no OH&P; the star rate adds none). You enter the quantity per unit; the star rate and its Use buttons work as before.
- A Non-SOR line remembers the ASOR resource it was priced from. On reload, a copied quote that has expired or been rejected in the library since is flagged on the line. The 3-quotations rule and its warnings are unchanged.
- Database: run supabase/schema.sql (new columns occm_lines.lib_code and occm_quotes.lib_id, new read-only function crm_occmlib). No Code.gs change.

## v5.8.0 — 18 Dec 2026

- Estimate Engine › Priced BQ (Excel) now has the full ARZA priced BQ standard v3: Summary, bills, Rates, Prelims, Resources, Production, QS Schedules, Queries & checks and Programme, tabs coloured by function (navy, orange, green, teal).
- Resources: every price the rates use (code, type, unit, price, Conf., source, best valid quote, price date; red date over 12 months). Each line is broken down to library resources: build-up lines x the line quantity, build-ups inside build-ups too; a sub-contract build-up is one sub-contract item; past build-ups and typed net costs stay one item each.
- Production: the Outputs keys (outputs, consumption, ratios) the build-ups use, with value, formula, status (Confirmed / Assumed / Standard) and the build-ups that use them.
- QS Schedules: the buying list: total and order quantity per resource, price and Conf. (linked to Resources), value, % of cost, rank, best valid quote or “Get 3 quotes”, needed-by and status (To quote / Quoted / Ordered / Delivered). Its total must equal the net cost on Rates (new automatic check on Queries & checks).
- Programme (DRAFT from the BQ): one activity per bill heading in BQ order after mobilisation and joint measurement, then cleaning and CPC; duration = labour man-days from the build-ups ÷ crew size (C9, default 4), at least 1 day; Brunei working week (Friday and Sunday off). Change the site possession date (C6) or the crew size and every date and Gantt bar moves. Method statement rows to fill in, and the Primavera P6 TASK / TASKPRED tables. Summary shows the contract period.
- Database update (runs on merge): crm_estres (new). No Code.gs change.

## v5.7.0 — 17 Dec 2026

- FM › Collections › Cycle review (new): the old claims cycle against the new one, by contract year of first submission. Days from first submission to certificate and to payment (average and median), certificate to payment, returns per claim, claims returned at least once, certified within 60 days, open claims and their age, LADs % of gross.
- Days with JPPE against days with ARZA per claim, from the dated history: shows whether the delay is the client’s review or ARZA’s corrections.
- Claim-by-claim timeline (first sent, certified, paid, returns, days), Print review (A4 landscape) and Excel export, for the Phase 3 keep / change / stop review.
- Database update (runs on merge): crm_fmcycle (new). No Code.gs change.

## v5.6.0 — 17 Dec 2026

- FM › Collections (new tab): the claims & collections page for top management, read-only for Management. Benchmark (contract less B1 ÷ contract months × months elapsed) against claimed, LADs, certified and paid, for the contract year and to date; outstanding; the last update date.
- Where the money sits now: prepared / on hold, submitted with JPPE, returned to ARZA, certified not invoiced, invoiced unpaid, with the claims late in each stage. Overdue by age from the first submission: 0–30, 31–60, 61–90 and over 90 days.
- Money held up and why: every unpaid claim, late ones first, with days in stage, days since first submission, amount, reason, next action and owner. QS / admin can set the next action and owner per claim (blank = the default for the stage).
- Monthly PDF (1 page, A4 landscape) for the management meeting, and Excel export (summary + held-up list). Cycle times: submission to certificate, certificate to payment.
- Alert days per FM contract (FM › Claims › FM BQ & set-up): returned 14, with JPPE 30, certified not invoiced 14, invoiced not paid 60 by default. The bell uses them and adds certified claims not invoiced.
- Dashboard: FM claims “With the client” and “Outstanding” open the Collections tab.
- Database update (runs on merge): fm_claims next_action, action_by; fm_terms alert days; crm_fmcollect, crm_fmclaimnext (new); crm_fmalerts, crm_fmsetup, crm_fmclaims changed. No Code.gs change.

## v5.5.0 — 17 Dec 2026

- FM › Claims: claims now follow MOE’s real path. New steps: OIC verified, and Returned by the client (the reason is required; type “No reason given” if JPPE gave none). A returned claim comes back as the next revision with its lines open for correction, then goes back with Submit (resubmission). The number of returns and the first submission date are kept, so days waiting count from the first submission.
- FM › Claims: Put on hold / Clear hold with the reason and the date; the claim keeps its step and the list shows the days on hold.
- FM › Claims: every claim shows the days in its current stage, its returns, missing documents and hold. New KPI Returned to ARZA; OIC verified counts as with the client.
- FM › Claims › a claim › Documents: the evidence checklist JPPE needs before it receives a claim. Add standard list gives the claim documents (signed invoice with contract no., Summary / AttachmentA, EFT, Form X, Ministry of Development registration, LOA, licence) and the per-bill ones (A1 attendance and certificates, B1 OCCM approval and completion, C7 TOMMS WR list, OIC-signed sheets and photos for each C bill). Tick received with the date and a link. Required documents not ticked stop Submit unless you give the reason.
- FM › Claims › a claim › History: every step with its date, revision, amount, reason and who recorded it.
- Claims made outside the app (totals only) can now be recorded with their bills, status now (Submitted, OIC verified, Returned, Draft), first submission, returns and last return reason, and they move through the same steps. Excel export has the new columns.
- Bell: FM claims returned 14+ days and not resubmitted, with the client 30+ days in one stage, and on hold.
- Database update (runs on merge): fm_claims new columns and statuses; new tables fm_claim_events, fm_claim_docs; crm_fmhold, crm_fmdocs (new), crm_fmdocstd (internal); crm_fmclaimstatus, crm_fmclaimsave, crm_fmclaim, crm_fmalerts, crm_fmdash changed. No Code.gs change.

## v5.4.0 — 17 Dec 2026

- Menu: Pricing is now ASOR (Arza Schedule of Rates) with two pages only: Rate Library and Estimate Engine. Quote prices and Rate proposals moved to the RFQ menu. BQ Library and Masterlist moved to the bottom of the Reports menu, marked backup (to retire).
- Dashboard: Rate library health is now ASOR health and shows the main figures only: prices up to date, Conf. A / B / C, top-50 due for refresh and past tenders (Valid quotes and Build-ups taken off; build-up errors and moved rates still show in the bell).
- Arza Schedule of Rates page (was ARZA Rate Library): new header like the QS CRM top bar, which stays on top when the page scrolls, with the logo, the version (e.g. v5.4.0), links to Rate Library, Estimate Engine and QS CRM, and “Welcome, <display name>” with the role. The tabs stay under the header and every table sits in a box that scrolls inside, with its header row fixed. The Estimate Engine page has the same header.
- FM › Schedule of Rates: items listed A to Z by item code, numbers in natural order (A2 before A10). The term-contract page lists them the same way.
- Fixed: FM › Inventory could fail with “invalid input syntax for type date: "-01"” when opened with no month chosen; it now opens the current month.
- Database update (runs on merge): crm_fmstore changed. No Code.gs change.

## v5.3.2 — 16 Dec 2026

- Priced BQ (Excel) now follows the ARZA priced BQ standard v3: tabs in order Summary, bills, Rates, Prelims, Queries & checks, coloured by function (navy = submission, orange = how the rates are built, green = QS control); Calibri, every cell centred vertically, codes, units, Conf. and status centred, money as 1,234.00 with negatives in red brackets, total rows 12 pt bold.
- Queries & checks: Status is now Open / Critical / Closed (green Closed and OK, yellow Open and INFO, red Critical and CHECK with white text); Critical counts as open. Summary ends with one CHECK STATUS line. The colours now also show in Excel (they could go blank before).
- No database or Code.gs change.

## v5.3.1 — 16 Dec 2026

- Estimate page: new Bills & mark-up view: overhead and profit per bill (blank = the tender mark-up). Order: a line’s own mark-up, then its bill’s, then the tender’s. Net cost, amount and margin per bill.
- Estimate page: new Prelims view: itemise the preliminaries at net cost (supervision, insurances, bond, site office, transport, temporary services, safety, testing …). Either spread them over the rates as GA% (GA% = prelims net cost ÷ net cost of the cost-based lines; lines at an SSOR or typed rate do not carry it) or price them in the client’s prelims bill and keep the list as the cost check. The net cost and margin tiles include the prelims.
- Estimate page: Priced BQ (Excel) downloads the estimate in the simpler layout: Summary (tender sum, our net cost, margin, one READY TO SUBMIT / items-to-clear status), one sheet per bill in the client layout with 2 grey internal columns, Rates (one row per line: basis, Conf., GA, overhead, profit, rate as a live formula), Prelims, and Queries & checks with ONE status column (Open / Closed) and automatic checks (unpriced, below cost, Conf. C, Excel total = QS CRM total).
- Database update (runs on merge): public.est_bills, est_prelims, est.prelims_mode; crm_estbill, crm_estprelims (new), crm_estga (internal); crm_est, crm_estlj, crm_estsend changed. No Code.gs change.

## v5.3.0 — 16 Dec 2026

- New Estimate page (Pricing › Estimate, or the Estimate button on a tender’s Details): load the client’s blank BQ (bill sheets B1, B2 … or a BQ / SOQ sheet) and price it from the rate library. Each line is matched word by word (and by unit) against the ARZA SOR build-ups, library resources, past tender build-ups, past tendered rates and the MOE SSOR; the best matches show beside the line and all of them in the line’s window. Nothing is priced until QS chooses.
- Each line has a cost basis (build-up, resource, past build-up or a typed net cost) and the rate = net cost × (1 + overhead) × (1 + profit), with the tender mark-up (library default unless changed) and an own mark-up per line; or a selling rate (SSOR item, past tendered rate or a typed rate). Costs follow the rate library live. Totals, net cost and margin per bill; below-cost, no-cost and no-quantity lines are flagged. Accept build-up / resource matches of 60%+ in one go.
- SSOR rule (MOE / JKR tenders, decided 16 Dec 2026): Apply SSOR rule gives Conf. C lines the matched SSOR rate, never below our cost; those are flagged and keep our rate. Conf. A and B lines are never replaced.
- Reloading a revised blank BQ (addendum) keeps the cost basis, rates and mark-up of lines with the same item ID. Send to tendered BQ writes the priced lines into the tender’s Tendered BQ and our tender sum (refused once revisions exist). The estimate is frozen when the tender is Submitted (or later) or its BQ is locked.
- Database update (runs on merge): public.est, est_lines; crm_est, crm_estload, crm_esthints, crm_estsuggest, crm_estline, crm_estset, crm_estaccept, crm_estsend (new); crm_estmatch, crm_estlj and helpers (internal). No Code.gs change.

## v5.2.0 — 16 Dec 2026

- Rate library › Past tenders (v5.2 tender analysis): loading a past tender workbook now also reads its priced bill sheets (B1, B2 …; internal pricing: the “… Priced” sheet; FM OCCM: the measured items) as BQ lines with their headings, and keeps each Rate Analysis line’s net amount for the bill. Totals and carried-forward lines are left out, so each tender’s BQ total matches its Summary sheet. Several workbooks can be picked and loaded at once.
- Past tenders shows each tender’s QS CRM result beside its BQ total: title, client, status, our sum, winner, winning sum and the difference (enter the result in QS CRM Tenders as before). A Build-ups / BQ lines switch searches either across all tenders. QS can enter the winning rate of a BQ line (with its source) when the winner’s rates are known; our rate against it is shown in %, and reloading the tender keeps it. Pricing viewers see BQ rates but no tender sums, winners or winning rates.
- New tab Refresh list: the top 50 resources by what they cost across the past build-ups, with library price, Conf., price date, best valid quote, share and the tenders that used them. Marked Refresh when the price is over 6 months old, undated, Conf. C or has no valid quote. Download it to Excel as the monthly quote-request list.
- Dashboard: new Rate library health box (prices up to date, Conf. A / B / C, valid quotes and those expiring within 30 days, top-50 due for refresh, build-ups moved or with errors, past tenders); each figure opens the rate library.
- Database update (runs on merge): pricing.past_bq; crm_prbq, crm_prwin, crm_prtop, crm_prhealth (new), crm_prtender, crm_prresult (internal); crm_prpast, crm_prpastload, crm_prbackup changed.
- Code.gs CHANGED (v5.2.0): the nightly backup also writes a “Past BQ lines” tab. Paste the new Code.gs, save, Deploy › Manage deployments › Edit › New version.

## v5.1.1 — 16 Dec 2026

- Rate library tables: codes and IDs (Q-00001, SUP-0001, build-up codes), amounts and dates stay on one line; descriptions take the remaining width and wrap.
- Past tenders are listed in natural order (T1, T2 … T10, FM 1, FM 2 … FM 10), also in the nightly backup.
- Database update (runs on merge): pricing.natkey, crm_prpast and crm_prbackup order. No Code.gs change.

## v5.1.0 — 16 Dec 2026

- Rate library › Build-ups (v5.1): the masterlist rate analyses now live in the database and recalculate. Each build-up = resource lines x Qty / unit (a number or a formula over the Outputs keys) + overhead + profit = the all-in rate; a line can use another build-up (its direct cost used). A sub-contract quote per unit replaces the build-up when given.
- Adopting a price, changing an Outputs key, a Labour & Plant input or the library mark-up recalculates every rate that uses it, and ARZA SOR follows (net cost = direct cost used, all-in = with mark-up). A rate that moves more than 15% from the last checked rate is flagged on Build-ups and in the QS CRM bell until QS marks it checked.
- New tabs: Outputs (production and consumption keys, formulas allowed), Labour & Plant (working time, on-costs, fuel; man-day, site staff and plant rates worked out; L and P rates set the price of the resource with the same code) and Past tenders. Mark-up: library default overhead and profit (from the Settings tab), with an own overhead or profit per build-up.
- Past tenders: load each priced workbook (Rate Analysis sheet; FM OCCM files: the FMOCCM sheet) from the tender folder. Items are reference only (Conf. C, dated by the tender) and searchable; Promote turns one into a library build-up. A workbook written by a script must be opened and saved in Excel first.
- Load masterlist v4 now also reads Build-ups, Outputs, Labour & Plant and Settings (with their formulas) and reports how many build-up rates the library reproduces to the cent. Pricing viewers see the full build-ups (read only).
- Database update (runs on merge): pricing.outputs, bu, bu_lines, lp_params, lp_items, past; crm_prxl (safe formula evaluator), crm_prcalc, crm_prbus, crm_prbu, crm_prpast, crm_pralerts, crm_prbusave, crm_proutput, crm_prlpsave, crm_prsettings, crm_prack, crm_prrecalc, crm_prpastload, crm_prpromote; crm_primport, crm_pradopt, crm_prresource, crm_prbackup changed.
- Code.gs CHANGED (v5.1.0): the nightly backup also writes Build-ups, Outputs, Labour & Plant (inputs and rates), Past tenders and Settings. Paste the new Code.gs, save, Deploy › Manage deployments › Edit › New version. setPricingBackup() need not be run again.

## v5.0.0 — 16 Dec 2026

- Rate library (v5.0): the pricing masterlist moves from the Google Sheet into its own area of the database (schema "pricing"), with its own page pricing.html (Pricing › Rate library). Same sign-in as QS CRM.
- Load masterlist v4 once: Rate library › Load › pick the .xlsx export (Resources, Quotes, Suppliers, ARZA SOR, Labour & Plant, Log; columns by header name). Prices never go into GitHub.
- Every resource shows its price date and age (amber over 6 months, red over 12 months; a red price counts as Conf. C) and the best valid quote: 3+ valid quotes = median (Conf. A), 2 = the higher (Conf. B), 1 = that quote (Conf. B). Expired, rejected and non-compliant quotes are left out; a quote with no validity counts for 30 days.
- QS / admin adopt prices (from a quote or with a source: invoice, site cost, build-up), add quotes and suppliers and add resources. Every price change writes a price-log line (old, new, source, who).
- New role Pricing viewer (ARZA admin staff): signs in to the rate library page only and looks prices, quotes and suppliers up. Management, project managers and Procurement can look prices up too; project engineers cannot.
- ARZA SOR and Labour & Plant come in as a fixed copy of masterlist v4; they recalculate from the library when build-ups move in (v5.1).
- Code.gs v5.0.0: nightly backup of the rate library into a Google Sheet "ARZA Pricing Backup" (run setPricingBackup() once).

## v4.9.0 — 12 Dec 2026

- Tendered projects and term contracts are now apart. Term contracts (the MOE FM contract and future ones) no longer count in the dashboard Tenders row (Won, Win rate), in Won projects: contract vs as-built, in the Tenders page KPIs and type cards, in Reports › Tender reports or in QS Performance. The tender register hides them unless the type filter is set to Term contract.
- Dashboard: the Tenders row is boxed like Projects and RFQs. Projects counts tendered projects only (Ongoing, For implementation, Overdue); the On hold tile is now Term contracts (opens FM). Closing next sits beside Won projects; FM claims & collections sits beside FM OCCM tenders, each half width.
- Header: Projects is renamed Works (tendered projects and term contracts). FM has its own amber outline, and the FM page an amber edge, to show it is a separate area. Reports menu: a new FM reports link opens FM › Reports (the reports stay on the FM page).
- FM tabs: OCCM tenders, Claims, Inventory, Schedule of Rates (new: the contract’s SOR, searchable, import from here too), Valuation (new) and Reports (was Valuation & reports).
- FM › Valuation: what the FM contract has earned month by month. Plan = (contract sum less B1 provisional / PC sums) / contract months from the commencement date; work done = the claim lines at contract rates less deductions and LADs; then claimed, certified and paid. S-curve, month-by-month table, by-bill table and Excel.
- FM › Reports: KPI dashboard with charts (OCCM approval rate, days to approve, OCCMs by status, work done and collections per month, outstanding by age, work done by bill, LADs per month, store purchases). The weekly QS FM report is the second sub-tab.
- Weekly QS FM report: the Step column of OCCM tenders this week shows only the status reached (e.g. Draft); the previous step and note show on hover. Long refs wrap, so the table fits.
- Database update (runs on merge): crm_is_term, crm_dashboard (term contracts left out), crm_fmval (new). No Code.gs change. SSOR descriptions cut with a leading … are fixed by a one-off SQL file (not in the repo).

## v4.8.1 — 12 Dec 2026

- FM › Valuation & reports: section 4 of the weekly QS FM report (Work items from Jira) now lists only the Jira items whose OFFICE field is FM-WORKS. Items marked HQ-WORKS, or with no OFFICE value, stay out. The old guess from the label “FM” or the words FM / OCCM / CCM / claim in the summary is gone.
- The Jira sync reads the OFFICE field (customfield_10077) and keeps it on every item, HQ items included, so an HQ report can use it later. A sync that did not carry the field shows a note in the report instead of a wrong list.
- Database update (runs on merge): jira_items.office, jira_sync.office_field, functions crm_jira_fm, crm_jira_store, crm_jira_week, crm_fmweek. Code.gs CHANGED: paste the new Code.gs in Apps Script and save (the hourly sync uses it from its next run), then Deploy › Manage deployments › Edit › New version (for the Sync Jira button). No need to run setJira() again.

## v4.8.0 — 11 Dec 2026

- FM › Valuation & reports: the weekly QS FM report has a new section 4, Work items from Jira. It lists the FM items of the week from your Jira work journal: Done this week (resolved Monday to Sunday), In progress (open and updated that week) and Planned for next week (To Do, due next week). FM items = label “FM”, or FM / OCCM / CCM / claim in the summary.
- An item that names an OCCM (FM-OCCM-0033, TENDER FM 3) or an FM claim (Claim No. 12) shows a button that opens it in the CRM; the Jira key opens the item in Jira.
- Untick an item to leave it out of the report; Save draft keeps the choice. Issue report freezes the ticked items as they were (a later change in Jira does not touch an issued report); Reopen makes the list live again. Print / PDF and Excel (new Jira sheet) carry the ticked items. Activities, issues and next week are now sections 5 to 7.
- Code.gs v4.8.0 reads Jira (read only, nothing is written to Jira): setJira() saves the site, your Atlassian email and an API token in Script Properties and installs an hourly sync (needs the secret key from setSupabase); Sync Jira in the report reads it at once, and the report syncs by itself when the last sync is over an hour old. Admin Settings › Connections › Test shows Jira on / off.
- Database update: run supabase/schema.sql (tables jira_items, jira_sync; functions crm_jirasync, crm_jjob_sync and the weekly report). Code.gs CHANGED: paste the new Code.gs, run setJira() once, then Deploy › Manage deployments › Edit › New version.

## v4.7.0 — 11 Dec 2026

- FM › OCCM tenders › an OCCM › Price this OCCM: price the OCCM inside the CRM, line by line, from the contract’s schedule of rates (the MOE SSOR 2024, imported once with its page refs, e.g. SI/26). + SSOR item searches it by item no. or words; + Daywork (AB) searches section AB only.
- Three kinds of line: SOR (SSOR rate, less the client deduction), Non-SOR (not in the SSOR: up to 20 quotations per item and a star-rate build-up = SOR daywork labour hours + quoted materials, no extra OHP, divided by (1 − deduction), with “Use” buttons for the rate) and Daywork (section AB, no deduction).
- Qty Calc per item: rows of Nos × L × W × H (or a typed result); the quantity is the sum rounded to 2 d.p., as in the OCCM template. Optional ARZA net cost per unit and general costs not claimable (van trips …) give the net cost and margin (the SSOR check).
- Saving the pricing fills the register: measured total, daywork and net cost, with the same locks as before (approved = locked) and the work-order value following an admin correction. A Non-SOR item with fewer than 3 quotes only warns: on the list, on Submit and in the bell.
- Revisions: New revision… freezes the pricing as it is (rev n) and carries on as rev n+1; submitting freezes the revision as sent. Compare with now lists the items added, removed or changed (quantity, rate, amount) and the change in the OCCM total.
- Export Excel in the OCCM template layout, with live formulas: For JPPE (Attachment A: TOTAL, LESS 21%, measured after deduction, daywork, TOTAL AMOUNT OF OCCM, signatures), FMOCCM_<no>, Qty Calc, SSOR Check (claimable rate, net cost, margin), Notes & Queries and Quotes (with the star-rate build-ups).
- Schedule of rates import takes a Page column and loads 7 000 items in well under a second (set-based); the SOR list shows the page under the item no. Database update: run supabase/schema.sql (no Code.gs change).

## v4.6.5 — 10 Dec 2026

- FM › Claims prints in MOE’s layout. Summary Bill: one row per building with its items (C1, C2: A, B, E per building) or one row per floor for long trade lists (C7: 2.1.1 … 2.4.6), with Total work rate, Total deduction, Gross, LADs imposed and Work done; months shown separately when a claim covers several.
- Cover letter = MOE’s INVOICE: To, Project title, Contract no., Progress Claim No., work done per bill A1 to C7, APPROVED AMOUNT, claim period, total in words, bank details and signatory. It shows the gross (before LADs) until the LADs are agreed, then the work done net of the agreed LADs (or the certified amount).
- LADs per building: on the LADs tab pick the building / floor of each work request; the trade letter is matched from the request type (Plumbing → J). The Summary Bill then shows the LADs on that floor, as Claim 12 does (e.g. Block A fifth floor 8.12); LADs not tied stay on a line of their own.
- AttachmentA (Excel): every BQ item with the tender rate, quantity and amount, and the work done previous (claims with a lower number), current and to date, in quantity (months for monthly items) and B$, with %, bill collections and the Summary of Payment Claim. Past claims kept as totals only are listed under it.
- Database update (runs on merge): functions crm_fmladset and crm_fmatt. No Code.gs change.

## v4.6.4 — 10 Dec 2026

- FM › Claims measured as MOE does, checked by rebuilding Claims 11 and 12 bill by bill (Claim 11 B$ 37,434.64 net; Claim 12 B$ 43,334.11 gross, LADs 79.91 / 92.63).
- C1 attendance % is rounded to 2 decimals before it is applied (70.21%), as on MOE’s appendix, so the claim matches to the cent; other bills (A1 absence, C7 days) are not rounded. The rounded bills are a set-up field (C1 by default).
- Required 0 now means nothing was done (0%) — e.g. a store with no visits — instead of 100%. Blank still means 100%.
- Vacant / under renovation / not performed: a new Vacant tick keeps the item’s work rate and deducts it in full, as MOE shows it (C7 2.4.6, bungalows C7 to C10). Untick In only for an item that is not part of the claim.
- Set… on a building or floor sets all its items at once: full month, vacant, not in this claim, or the days under FM from / to (each trade letter prorated, e.g. 2.4.5 = 24 of 31 days = B$ 596.91).
- A claim covers chosen bills (C1, C2, C7 or C5 alone) and can be for a past month; + Add a month puts more months of some bills on the same claim (Claim 19: C2 for June, July and September). An item already claimed for the same month on another claim starts left out, is flagged, and a claim with a double cannot be submitted.
- Amount typed: the amount claimed can be typed over the calculation on any line (e.g. the first Performance-bond instalment).
- Instalment basis for A1 lump sums paid monthly (help desk, bond, insurances): the instalment (blank = amount ÷ contract months, e.g. 2,000 ÷ 60 = 33.33) a month; the last one takes the balance (33.53). Set the basis, instalment and what was claimed before the app in FM BQ & set-up › Items.
- WR list import: a second block with other columns under the list (Claim 11) is skipped instead of being read into the wrong fields.
- Database update (runs on merge): claim lines per item and month (vacant, amount typed), contract months, rounded bills, instalments; functions crm_fmline, crm_fmdups, crm_fmbills, crm_fmaddmonth and the claim functions updated. No Code.gs change.

## v4.6.3 — 10 Dec 2026

- FM › Inventory (new): the FM store of each FM contract — the same store as the contract’s Materials tab (one engine), for consumables and small parts bought for FM.
- + Purchase (receipt): shop / supplier, receipt no., date, paid by (petty cash, company card, cash, credit, reimbursement), link to the receipt photo, and the items with quantity and the price paid. The stock goes in at that price; an item already in the store is matched by name and unit. The same receipt cannot be entered twice; a receipt typed by mistake can be removed while its stock is unused.
- Issue to a work order (or with a note on where / what for), valued at the weighted average cost; undo an issue. Stock list with balance, average cost, value, last in and last issued.
- Month view: bought (by how paid, petty cash shown on its own for replenishing), issued (per work order), stock value. Print the month (petty-cash and reimbursement receipts first) and Excel (stock, purchases, issues).
- Database update (runs on merge): table fm_purchases, stock moves carry their purchase and work order, functions crm_fmstore, crm_fmbuy, crm_fmbuydelete, crm_fmissue. No Code.gs change.

## v4.6.2 — 10 Dec 2026

- FM › Valuation & reports (new): the weekly QS FM report per FM contract, Monday to Sunday. Pick any week (arrows, date or a saved report). Figures come from the app: OCCM steps that week, new OCCMs, open OCCMs with days waiting; FM claim steps and the latest claims; payments received that week and month; outstanding by age (0–30, 31–60, 61–90, over 90 days) and per claim.
- Your text per week: activities, issues / help needed, plan for next week; one click adds the week’s activity log to the activities. Save draft, Issue (locks it), Reopen. Print / PDF on the letterhead and Excel.
- Dashboard: the two “Reserved for FM reports” panels now show FM: OCCM tenders (submitted and waiting, approved this month, in progress, waiting for CPC, drafts) and FM: claims & collections (latest claim, with the client, collected this month, outstanding, this week’s report). Click a line to open that FM tab. Accounts without amounts see a note instead.
- Database update (runs on merge): table fm_weekly and functions crm_fmweek, crm_fmweeksave, crm_fmdash. No Code.gs change.

## v4.6.1 — 10 Dec 2026

- FM › Claims (new): monthly progress claims of an FM term contract on its approved BQ. Import the BQ once from the claim workbook (sheet AttachmentA, columns A to I): bills A1 to C7, page REF, building no. and name, item, unit, rate, quantity and amount; Mth items are monthly, LS lump sums, Lot / No / Nos quantities. Bill titles are kept for the prints. The BQ cannot be replaced once a monthly claim uses it.
- Set-up: LAD % (15% by default), when LADs start (one month after submission as in Claims 11 and 12, or after the priority days), who the claim is addressed to, bank details, signatory, and which BQ items are in the claims (services not started, vacant buildings).
- A claim per month: each line claims the monthly rate × done ÷ required (attendance, cutting cycles, units serviced, working days), a % of a lump sum or the quantity done; items left out claim nothing. Totals per bill: total work rate, deduction, gross, LADs, work done. A new claim starts from the last one.
- LADs: import the month’s work-request list (the "CCM - LAD Calculation" sheet or any sheet with Work Request No and Date WR Submitted): LAD a day = CCM rate (or the BQ item rate) × LAD % ÷ days in the month the WR was submitted, × days late; open WRs show their days late without a LAD until completed; "Is LAD imposed? No" waives one. Checked on Claim 12: B$ 92.63.
- Steps: Draft → Submitted (the gross claim) → LADs agreed (the client’s figure) → Certified (amount and certificate ref.); back to draft opens a new revision while nothing is paid. The certificate becomes contract claim FM-nn on the term contract, so TAFIS, payments, retention and aging work as before (that claim is changed from FM › Claims only).
- Prints and Excel: cover letter with the gross claim in words, Summary of Claim, Summary Bill per bill, LAD calculation; Excel of the claim (summary, lines, LADs) and of the claims list. Past claims can be recorded as totals (gross, deductions, LADs, certified) so the history and payments carry on.
- Database update (runs on merge): new FM claim tables and functions. No Code.gs change.

## v4.6.0 — 10 Dec 2026

- New FM menu (Facility Management), separate from the tender side, for QS, admin, Management and project managers (amounts only; Project engineers do not see it). One page per FM term contract with four tabs: OCCM tenders, Claims, Inventory, Valuation & reports.
- OCCM tenders: the register of cost proposals for additional works — ref no. (FM-OCCM-0030), our revision, label (TENDER FM 2), MOE building, category, scope, prepared by, target and actual submission, the client’s approved OCCM no., start, practical completion, JPPE inspection, CPC, DLP end, LADs, links to the cost proposal and its folder.
- Money per OCCM: measured total, client deduction (21% by default), daywork (SSOR section AB, no deduction), value = measured total less the deduction + daywork, ARZA net cost and margin; the final measured (on-site / VO) total once measured. Amounts lock when the OCCM is approved (admin can still correct them).
- Steps: Draft → Submitted → Approved → In progress → Practical completion → CPC → Closed, or Rejected / Superseded / Cancelled, each with its date, note and history. Approving creates the work order (Additional works, at the value after the deduction) on the same contract so it goes on the monthly claim; practical completion completes that WO and the CPC certifies it.
- Bell: OCCMs past their target submission date, submitted 30+ days without approval, and 30+ days past practical completion without a CPC. Excel export of the register.
- Claims, Inventory and Valuation & reports tabs show what is coming (v4.6.1 FM claims, v4.6.2 weekly QS FM report, v4.6.3 FM store) with links to the contract’s current claims and materials.
- Database update (v4.6.0): new tables occm and occm_log and the crm_fm* / crm_occm* functions. Applied by the Database workflow when merged. No Code.gs change.

## v4.5.3 — 10 Dec 2026

- Dashboard tidied for the move to FM work: the RFQ tiles Waiting for approval, Awarded this month and Quotes expiring and the Revisions tile are removed. Expiring quotes and draft revisions still show in the bell.
- The Revisions awaiting approval and Rationalization by client panels are now placeholders reserved for the FM reports (coming with the FM module). Rationalized revisions are still on Contract › Rationalized BQ.

## v4.5.2 — 7 Dec 2026

- Pricing masterlist v4: the QS CRM now reads “ARZA Tender Pricing Masterlist – Dec 2026 v4”. Its tabs were renamed: Rates → ARZA SOR, Res → Resources, LP → Labour & Plant (RA → Build-ups, Prod → Outputs). The masterlist page shows the new columns (availability, lead time, stock, best quote, ABCi status, SSOR check).
- Code.gs changed (v4.5.2): paste it in Apps Script, run setMasterlist() once and deploy a new version. It reads the new tab names and still falls back to the old ones, so the v3 sheet keeps working until then.

## v4.5.1 — 4 Dec 2026

- Projects › Cost (lump-sum projects, amounts only; project managers see their own projects): the cost budget, the actual cost and the cost report.
- Cost budget (QS): import the ARZA tender workbook — the Rate Analysis and Prelims build-ups give the net cost of each BQ item by Labour, Material, Plant, Subcontract, Allowance and Preliminaries (quotation items at the quoted cost); items outside the build-up at amount ÷ (1 + the workbook’s own mark-up), provisional sums at face value. For jobs without a workbook: the contract BQ less one overhead & profit %.
- Actual cost: labour from the manpower day sheets (labour rate in force), materials issued from the project store at average cost, and cost lines for subcontract invoices, plant hire and other costs — typed (PM / QS) or imported from Excel (template or a ledger export; lines already recorded are skipped). POs not yet delivered show as committed.
- Cost report: budget vs earned (each item’s budget × its % done in the latest valuation) vs actual, cost variance and CPI, by cost head, by bill and by month; forecast final cost and margin. Print and Excel.
- Projects › Final account (QS): JKR-style statement — contract sum, less provisional & PC sums, add sums expended, remeasurement (final quantities typed or filled from a measure set), approved variations, other adjustments = final contract sum; less LADs and amounts certified = balance. Draft → Submitted → Agreed (client ref, agreed sum); printed with its schedules. Open variations must be decided before it is submitted.
- When the final account is agreed and the valuation payments reach the agreed sum, the project’s final payment is recorded by itself; the project is archived once the DLP has ended.
- Bell: cost overrun (actual above 110% of the budget earned, or above the whole budget), no cost budget on an Ongoing project, final account not agreed 30 days after completion.

## v4.5.0 — 4 Dec 2026

- Projects › Variations (lump-sum projects): the VO register, numbered per project (T08-VO-001). Engineers raise variations from a site / client instruction, a design change or a measurement “not in the BQ” (no amounts); the project manager or QS prices them (BQ rate, pro-rata, star rate, daywork, quotation or a lump sum, negative for an omission) and submits them; QS records the client’s approval with the approved value and ref, a rejection or a withdrawal. Excel export.
- Projects › Valuations (amounts only): cumulative interim valuations (T08-V01, V02 …) on the contract BQ (approved rationalized revision, else the tendered BQ). Per item the % done or the quantity done, with suggestions from the site measurements and the programme; approved variations at %; materials on site. Each valuation starts from the last one’s figures.
- Retention from the project settings (% of the gross value, capped at the limit % of the contract sum, or the client’s figure by hand); half released from practical completion, the rest at the end of the DLP. Liquidated damages and other deductions; less the previous valuations (certified amount, else the amount claimed) = amount of this valuation.
- Steps: Draft → Submitted (frozen) → Certified (client certificate no., amount certified) → Part paid / Paid with each payment recorded; outstanding and aging. QS and admin prepare and certify; the project manager and Management read; engineers never see amounts.
- Printed interim valuation (JKR style) on the letterhead: summary A–K, summary by bill, approved variations, materials on site, signatures, annex of the BQ items valued; Excel export of the valuation and the valuation history.
- Bell: measurements not in the BQ without a variation, draft variations to price, variations waiting 30+ days for the client, certified valuations unpaid 60+ days, no valuation for 35+ days on an Ongoing project. The Quantities tab links its “not in the BQ” lines to the Variations tab.

## v4.4.1 — 3 Dec 2026

- Projects › Materials (every project and term contract) and Projects › Main store: purchase orders, deliveries, stock and the material need list.
- Purchase orders numbered per store (T08-PO-001, P04-PO-002, MAIN-PO-001): direct, or from an awarded RFQ (RFQ page › Create PO) with the awarded landed B$ prices per line (freight, duty and local charges spread over the lines). QS and the project manager issue them; Procurement can prepare drafts from an award. Above the approval limit (B$5,000, admin can change it) the boss’s approval document is required. Printed PO on the letterhead with Prepared by / Approved by / Supplier acceptance.
- Deliveries by the site team: partial deliveries against the PO, DO no., photo link, notes; the PO moves to Part delivered / Delivered; over-delivery is refused. A fully delivered RFQ purchase fills the RFQ delivery date (on time vs the required date).
- Stock per store: receipts from deliveries, issue to the works (programme activity, BQ item), transfer between stores (main store ↔ sites), adjustments after a stock count (PM / QS, with a reason); undo with checks so the balance never goes below zero.
- Valuation at the weighted average landed cost per store and item; items keyed by the masterlist resource code (M01 …) when known, else description + unit. Project engineers see quantities only — no prices, totals or costs.
- Need list per project (import from Excel: Code, Description, Unit, Qty, or type it): need vs ordered vs received vs issued vs on site, and what is still to order.
- Bell: PO deliveries past the required date; draft POs waiting more than 7 days. Excel export of stock, movements and POs.
- Database: new tables purchase_orders, po_lines, deliveries, stock_moves, stock_costs, material_needs; settings po.approval_limit. Applied by the Database workflow. No Code.gs change.

## v4.4.0 — 3 Dec 2026

- Projects › Quantities (lump-sum projects): the contract BQ (latest approved rationalized revision, else the tendered BQ) against the measured quantities, item by item — contract qty, measured, difference, ±10% flags; amounts at contract rates for roles that see project amounts.
- Engineers measure from their phones: pick the BQ item, location, Nos × L × W × H (a negative Nos is a deduction) or the quantity; work not in the BQ is kept as “possible variation”. These go to the measure set “Site”, which Contract › As-built and its reports see too.
- Project managers and QS import a Breakdown QTY on the project page into other measure sets (“Interim 1”, “Final” …). Excel export in the Breakdown QTY layout (re-importable). The name “Site” is reserved for the in-app measurements.
- Projects › Manpower (projects and term contracts): day sheet by trade (masterlist L-codes) and party (ARZA or a subcontractor), workers, normal and overtime hours, optional programme activity; copy the last sheet; days without a sheet are listed.
- Labour cost: each day is costed with the masterlist labour rate in force on that day (8 h per man-day, overtime × 1.5 by default); QS loads the rates from the masterlist (Manpower › Labour rates), earlier days keep the earlier rates. Subcontract labour is recorded, not costed. Project engineers never see rates or costs.
- Manpower schedule: planned man-days per month and trade (project manager / QS); By month shows actual vs planned man-days, a histogram and, for roles with amounts, actual vs planned labour cost. Excel export.
- Bell: your Ongoing projects with no manpower day sheet on 3 or more working days.
- Database: new tables labour_rates, manpower_entries, manpower_plan; asbuilt_items gets by_id / at. Applied by the Database workflow. No Code.gs change.

## v4.3.1 — 3 Dec 2026

- Pricing masterlist: the QS CRM now reads the “ARZA Tender Pricing Masterlist – Dec 2026 v3” (Dec 2026 prices, labour / plant build-ups on its LP tab).
- Apps Script: Code.gs v4.3.1 keeps the masterlist link in one place (MASTERLIST_LINK at the top) and uses it directly, so a new version of Code.gs is enough to switch sheets. Paste Code.gs, run setMasterlist() once, then Deploy › Manage deployments → Edit → New version.
- Admin Settings › Connections › Test now names the masterlist sheet being read, so an old link shows at once.
- Accepting a rate proposal for a labour (L) or build-up plant (P) code is refused with a clear message: those prices are formulas from the masterlist LP tab (wages, hire, fuel) and are no longer overwritten.
- No database change.

## v4.3.0 — 29 Nov 2026

- Projects › Programme: a project page now has the tabs Overview, Programme and Daily progress (term contracts keep their own tabs).
- Import the programme from the ARZA tender workbook: TASK + TASKPRED (activities, durations, logic, the P6 import sheets) and the Programme sheet (budget per activity, BQ items, day 0, weekend pattern). The P6 import file alone works too.
- Scheduling in the app: working calendar (5-day week Fri & Sun off, 6-day week, or other patterns; Brunei public holidays optional), critical path (FS / SS / FF / SF with lags), total float; day 0 set to the real award or commencement date. Checked against the workbook’s own ES / EF.
- Baseline and current programme: the first import is baseline 1; re-imports and re-scheduling keep the baseline unless a new one is asked for (e.g. after an agreed EOT). Activities with recorded progress cannot be dropped.
- Daily progress for engineers (phone friendly): % complete to date per activity, workers, notes, day note and photo link; milestones ticked as achieved; lower % needs a note.
- Planned vs actual: cost-weighted by the BQ value of each activity (duration-weighted when the file has no budgets), preliminaries follow time; monthly S-curve; 2-week look-ahead; late start / late finish flags; project flagged when 5+ points behind.
- Activity list with baseline / current / actual dates, float, critical path and bars; Excel export with the Programme status and P6-ready TASK / TASKPRED sheets. Budgets are never shown to Project engineers.
- Bell: projects 5+ points behind programme, late activities.

## v4.2.0 — 29 Nov 2026

- Projects › term contracts: a term-contract project now has the tabs Overview, Work orders, Claims, Schedule of rates and Set-up.
- Work orders: client WO no. (duplicates refused), ARZA WO no. (P02-WO-0001 …), date received, location, category, priority, engineer. The SLA dates (response, completion) come from the priority; overdue work orders are flagged.
- Work-order status: Received → Inspected → Quoted → Approved → In progress → Completed → Certified → Claimed → Uploaded to TAFIS → Paid, with On hold and Cancelled. Engineers move a WO up to Completed and add photos; QS certifies it (JCC ref); the claim steps follow the monthly claim.
- Values: SOR lines (qty × contract rate, ± the contract %) or a quotation, approved value and LPO ref. Project engineers never see an amount.
- Schedule of rates: import from Excel (SOR template), search, contract ± % shown. Set-up: SOR basis, payment terms, SLA table (priority → hours / days), recurring monthly items.
- Monthly claims: a draft takes every certified, unclaimed WO and that month’s recurring items; add or remove lines; retention by the contract % up to its limit (or set by hand); submit, TAFIS upload date, part payments, retention release.
- Collections: outstanding by age (0–30, 31–60, 61–90, over 90 days), retention held, certified not claimed, claimed to date vs the ceiling and % of the term elapsed. Payment-request letter (PDF on the letterhead) with the unpaid claims by status and an annex of their work orders.
- Import of existing work-order lists (template or the client’s own headings): preview first, duplicates on the client WO no. skipped, claims built from the Claim no. / TAFIS / Paid columns. Templates come with SAMPLE rows; the admin can clear a trial import.
- Bell: work orders overdue vs SLA, completed WOs to certify, certified WOs not claimed, claims unpaid over 60 days, a monthly claim not made yet.
- Apps Script: Code.gs v4.2.0 adds the work-order photo upload (paste it and deploy a new version). Until then photos can be added as links.

## v4.1.1 — 27 Nov 2026

- Security: the Excel library is updated to SheetJS 0.20.3. Version 0.18.5 could be misused by a specially crafted Excel file (prototype pollution, CVE-2023-30533, and a slow-parsing flaw, CVE-2024-22363).
- Security: a Content Security Policy now allows only this site’s own scripts and connections to Supabase, the Google Drive file service and the DNS check. Injected scripts and connections to other sites are blocked.
- Security: nothing loads from outside CDNs any more (the supabase-js and SheetJS fallbacks are removed); everything is served from this site.
- Security: the app and the supplier quote page do not show when another website embeds them in a frame (clickjacking). The quote page sends no referrer, so its link token never leaks to other sites.
- Chrome / Lighthouse: page description and theme colour; menu links are proper links (keyboard and screen-reader friendly); grey secondary text is a little darker for readable contrast (4.5:1).
- For developers: node scripts/version.mjs csp writes the policy (the changelog and bump commands run it); the check fails when it is out of date. No database or Code.gs change.

## v4.1.0 — 20 Nov 2026

- New Projects tab (beside Contract): the register of every project with status, commencement, revised completion (with EOT), days left / overdue and the project manager. Filters by status and type, and a search.
- A tender set to Won becomes a project automatically (same T-number, status For implementation). Won tenders already in the system have been added.
- “Add existing project” and “Add term contract” (QS / admin) for jobs that never came through the Tenders tab: they get their own P-numbers (P01, P02 …).
- Project page: contract details, dates, EOT, warranty (DLP), client rep, amounts (contract sum, LAD, ceiling, retention — not shown to Project engineers), team, status history, and a dropdown to switch projects.
- Statuses: For implementation → Ongoing (automatic on the commencement date, or by hand) → On hold (reason + note + date; hold days counted for EOT evidence) → Completed (actual completion starts the warranty) → Archived (automatic only when the warranty has ended AND the final payment is recorded). The admin can cancel (with a reason) or restore.
- Team: Project managers change only the projects they are on (details, status, team); Project engineers see only their projects. QS / admin set any team.
- Dashboard: a Projects card (ongoing, for implementation, on hold, overdue); Project engineers get their own projects list. The bell lists projects past their completion date and holds longer than 30 days.
- Apps Script (Code.gs) changed: file uploads accept P-numbers. Paste Code.gs and Deploy › Manage deployments › Edit › New version (only needed before storing files for a P-project).

## v4.0.0 — 20 Nov 2026

- Roles and access (v4 Projects groundwork): one permission matrix decides who may open and change each part of the app, and the database enforces it — before, any signed-in account could read every table.
- Six roles: Admin · QS · Management (reads everything incl. money, verifies value-log entries) · Project manager (Tenders, Contract, BQ Library and Masterlist read only, his own projects from v4.1, no RFQs or QS Performance) · Project engineer (his own projects only, never any amount) · Procurement (new: RFQs, Suppliers and Review queue only).
- Procurement can record an award only with the boss’s approval document: upload the signed approval / email in the award window or paste its link or memo reference. The RFQ page shows the document and “recorded by Procurement”. Reopening an award and recording savings stay with QS / admin.
- Menus show only the pages the account may open; Procurement starts on RFQs. The notification bell and the dashboard only use what the role may see. The Project engineer dashboard is a placeholder until the Projects tab (v4.1).
- Admin Settings › Users: the role list has the new labels and Procurement; a short note under each role says what it can do.
- Database: area policies instead of one read policy; project team table ready for v4.1 (Project managers change only the projects they are on). Run automatically by the Database workflow.
- Apps Script (Code.gs) changed: file uploads, the masterlist and masterlist updates follow the same roles (Procurement may upload quotes and award approvals; Project engineers cannot read the masterlist). Paste Code.gs in Apps Script and Deploy › Manage deployments › Edit › New version. Until then Procurement pastes the approval link instead of uploading.

## v3.3.1 — 19 Nov 2026

- QS Performance: the page heading no longer names the contract clause (“of the ARZA contract (clause 12)” removed).
- QS Performance PDF: the “Basis — Contract KPIs (clause 12)” field is removed from the report header; the Period line now spans the row.
- No database or Code.gs change.

## v3.3.0 — 19 Nov 2026

- New: Reports › QS Performance — the QS function measured against the 8 KPIs of the contract (clause 12), month and cumulative from a start date (Admin Settings › Company & letterhead; set to 1 October 2026). Totals at the top: contract value won, savings, collections, hours saved, on-time submission, win rate. One section per KPI, a six-month trend and links to the tenders and RFQs behind each figure.
- Built from existing records, no double entry: tenders handled by status, value submitted, win rate (won ÷ decided), contract value won (approved contract sum, else tendered), own vs winning sum, on-time submission (submission date vs closing date), pricing database upkeep (rate proposals accepted, quote prices captured, suppliers added) and RFQ reply rate / cycle time.
- Procurement savings: the award now records the awarded landed cost against the median landed cost of the quotes that pass the checks, and against the masterlist budget for lines with an ML code. RFQs awarded earlier: “Record savings” on the RFQ page.
- Value log: value engineering accepted, claims / collections received, cost savings, time saved, other — with tender or project reference, amount, hours, description and an evidence link (or upload to Drive). Verified by someone other than the person who recorded it; management (viewer) accounts can verify. A changed figure needs verifying again.
- PDF: “QS Performance Report — <Month YYYY>” on the letterhead, same style as the RFQ monthly KPI report.
- Notification bell: submitted tenders with no result 30+ days after closing, won tenders with no contract sum, value-log entries waiting for verification or without evidence, awarded RFQs without savings.
- Viewers see the full report and value log (read only, plus Verify). No salary or personal data is stored.
- Fixed: Quote prices and Rate proposals pages stayed in the page after signing out.
- Database: value_log; savings columns on rfqs; settings perf. Applied by the Database workflow after merge. No Code.gs change.

## v3.2.2 — 17 Nov 2026

- Notifications: a bell beside the theme button replaces the Dashboard "To do" card. It lists everything that needs attention, on every page: tenders past or near their closing date (7 days), records with no status, revisions waiting for approval, supplier reminders due today, RFQs ready to compare, quotes about to expire, awards with no delivery recorded, suppliers in the review queue, rate proposals and, for the admin, unfinished setup and mailbox errors. Click an item to go there; items clear by themselves once dealt with. Checked every 5 minutes.
- My profile: add a profile picture (JPG, PNG or WebP). It is cropped to a square, shrunk and shown in the header and the account menu; Remove brings the initials back.
- Dashboard loads with fewer requests (the bell and the dashboard share them).
- Database: profiles.avatar. Applied by the Database workflow after merge. No Code.gs change.

## v3.2.1 — 16 Nov 2026

- Check-up release: fixes, speed and polish found by reviewing v3.2.0 (code check, Supabase security and performance advisors, every screen on desktop and phone).
- Faster start: the Excel tools (880 KB) no longer hold up the first screen — they load in the background and on demand. The supplier quote page no longer downloads the sign-in library at all.
- Dashboard: new "To do" card — open tenders past their closing date, records with no status and, for the admin, unfinished setup (Google Drive link, suppliers, old exchange rates). RFQ tiles sit on one tidy row.
- Fixed: Tenders tile now says Open includes Pending; the comparison said "2 valid quotes" beside "3 valid" on the same page — it now says how many quotes pass the checks.
- Fixed: the mailbox daily limit counted automatic reminders twice.
- Safer links: quotation links, folder links and post links open only if they are web, mail or phone links.
- Phones: RFQ item names no longer squeezed to one word per line; the "Largest priced records" chart is readable (scrolls sideways).
- Database hardening from the advisors: fixed search path on every function, Supabase helper no longer callable from outside, faster profile rule, three missing indexes. Applied by the Database workflow after merge.
- Mailbox job: when it is not set up, each scheduled run now ends in seconds without downloading anything.
- No Code.gs change.

## v3.2.0 — 9 Nov 2026

- Tenders: new status Pending (priced, revisions still coming) between Pricing and Submitted; Pending counts as open. Dashboard "Closing next" shows every tender closing in the next 30 days and at least the 5 nearest (later ones greyed).
- Quote scoring: each quote gets a score of 100 from price (landed B$), lead time, payment terms and supplier reliability (replies, on-time deliveries, quality). Weights in Admin Settings › RFQ settings. The proposed supplier is the highest score among the quotes that pass.
- Must-pass checks per RFQ (all lines priced, to spec, still valid, arrives in time): a quote that fails cannot be proposed; defaults in RFQ settings. Shown in the comparison, the approval pack and the Excel.
- Quote validity alerts on the RFQ page and the Dashboard (default: quotes running out within 7 days).
- Supplier quote link: each supplier gets a private link (in the email, WhatsApp and reminder texts, and a 🔗 Link button) to type prices on a simple page without a login; the quote lands in the comparison marked "online". Can be switched off.
- Award: total, saving and scores are kept; items with an ML code become masterlist rate proposals (landed B$ per unit). Pricing › Rate proposals: Accept writes the price into the masterlist Resources tab (confidence A, source) and logs the old price.
- Delivery rating after the award (date, on time, quality 1-5) feeds the supplier scorecard and the reliability score.
- Pricing › Quote prices: price history per material from every quote (B$ per unit, awarded ones marked, vs lowest); "price history" link on each RFQ item.
- Monthly KPI report (PDF, on the letterhead) in Reports › RFQ reports, compared with the manual baseline set in RFQ settings; supplier scorecard on every supplier card.
- Reply-rate learning: the number of suppliers to contact per RFQ now comes from the valid-quote rate of the category on earlier RFQs (shown in RFQ reports).
- Goal guard on the RFQ page when short of 3 valid quotes: add next-best suppliers (all zones), find more in the next zone, log a marketplace post, mark Short. Marketplace posts card (Alibaba RFQ, Made-in-China, Facebook groups …) per RFQ.
- Saved discovery prompts per material category (RFQ settings, or "Save as … prompt" in Find more suppliers).
- Mailbox connection (optional, off until the boss approves): a scheduled GitHub job sends queued RFQ emails and due reminders from qs@arzabrunei.com within a daily limit and picks up replies (supplier marked Replied, attachments to Drive). Admin Settings › Connections › Mailbox.
- Screen sizes: layout checked and fixed for phones, tablets / iPad, notebooks, laptops and large desktops.
- Code.gs changed (v3.2.0): mlUpdate (accepted rate proposals into the masterlist) and the optional setJobKey() for the mailbox job. Paste it and deploy a New version; the links stay filled in.
- Database: rate_proposals, rfq_postings, mail_outbox, mail_inbox; quote tokens, scores and delivery on RFQs; settings scoring, rfq_opts, kpi_baseline, prompts, mailbox. Applied by the Database workflow after merge.

## v3.1.3 — 9 Nov 2026

- Quotes: Enter quote on the send list (or + Enter a quote): unit price per line, MOQ, currency, delivery terms, lead time, validity, payment terms, brand, freight / insurance, import duty %, clearing and local delivery, the quotation file (uploaded to Drive › Procurement › <RFQ>) or a link. Revised quotes keep the earlier revision.
- Comparison on the RFQ page: unit prices in B$ side by side (lowest per line highlighted), landed total at site in B$, lead-time warning, validity, payment terms, checks (partial, expired, not to spec, no FX rate), rank, saving vs the highest valid quote, and a budget check against the pricing masterlist (ML code per item).
- Recommendation, approval pack PDF on the ARZA letterhead (To: Quantity Surveyor, qs@arzabrunei.com — set in Admin Settings), Mark approval pack sent (FX rates of the day kept), Record award (approved by, date, PO no.) — then Thank-you / Regret buttons by email or WhatsApp. Comparison Excel export.
- FX table (B$ per USD, MYR, CNY …; B$ = S$) in Admin Settings › RFQ settings, pre-filled with the 9 Nov 2026 mid-market rates — confirm before an approval pack.
- Find more suppliers: paste the AI's answer straight back into the app — each supplier is checked (format, duplicates, mail server), saved as Unverified and put on the send list with its Email / WhatsApp buttons. Clear guidance when the supplier database is still empty.
- Dashboard is now the page you land on after signing in, with RFQ tiles (open, chase today, quotes to compare, waiting for approval, awarded this month).
- Admin Settings (was Team & access) with tabs: Team & access · Company & letterhead · RFQ settings · Connections. The official ARZA letterhead from the Word file (logo, Jawi name, RC no., address, phone, email, website) is built in and used on RFQ PDFs and the approval pack.
- Connections: paste the Apps Script web app URL once — it is saved in the database for every user (fixes "Drive file service not set" when adding a team member). Test button shows Drive folder, masterlist and team-accounts status.
- Browser tab title is just "ARZA QS CRM SYSTEM" (no version).
- Sign out then sign in as someone else: one connection per page (no more "Multiple GoTrueClient" warning); the sign-in page keeps what you already typed.
- Code.gs changed: ARZA's Supabase URL, publishable key, Drive folder and masterlist links are filled in; re-running setSupabase() no longer removes the saved secret key; ping reports whether team accounts can be created. Paste Code.gs in Apps Script, run setSupabase / setDriveFolder / setMasterlist if needed, then Deploy › Manage deployments › Edit › New version.
- Database: new tables quotes, quote_lines; RFQ award columns; settings fx and connections. Applied by the Database workflow after merge.

## v3.1.2 — 8 Nov 2026

- RFQ › RFQs: the RFQ register with KPIs and a Chase today list (reminders due, per the urgency timetable and Brunei working days).
- New RFQ: type the boss's list into a fill-in-the-blanks table (Enter moves down), paste it from Excel, or import an item-list file (template provided). Category is guessed from each item; urgency and the quote deadline follow from the earliest required-on-site date. RFQ numbers RFQ-YYMM-NNN, restarting each month.
- Add suppliers: proposed from your supplier database by category and the zones allowed by the urgency (urgent = Brunei + Borneo first, restock = China first …), ranked by verification and past replies, with a contact target of about 10. Find more suppliers gives a ready prompt for Claude / Gemini in the import-template columns; Quick-add puts a supplier you know straight on the list.
- Send list: per supplier ① Email (Roundcube opens with the RFQ written) and ② WhatsApp (follow-up written, or the full RFQ when there is no email). Every click is recorded with date and time. Long RFQs (link too long) get a short email + "attach the RFQ PDF". Reminder 1 and the final reminder by email or WhatsApp, highlighted when due.
- Status per supplier (Replied, Quoted + valid quote tick, Declined, No reply, Bounced). A reply makes the supplier Verified; a bounced email with no phone on file makes it Failed. RFQ status follows automatically (Draft → Sent → Chasing → Comparison at 3 valid quotes) or is set by hand (Short, Approval sent, Awarded, Cancelled).
- RFQ PDF with the company letterhead (print / save as PDF). Import an existing Excel send list (e.g. RFQ-2611-002) with its statuses and dates.
- Reports is now a menu: Tender reports (as before) and RFQ reports — reply rate, quote rate, valid quotes, RFQs with 3+ valid quotes, response time; by category, zone, country, channel and per RFQ; Excel export.
- Review queue: Download template — Excel with the import columns, help and examples, categories and countries; example rows (starting "e.g." / "Example") are skipped on import.
- Database: new tables rfqs, rfq_items, rfq_recipients, rfq_clicks. Applied by the Database workflow after merge. No Code.gs change.

## v3.1.1 — 8 Nov 2026

- The Procurement menu is now called RFQ (Suppliers, Review queue).
- Material categories on the supplier form: tidy tiles in even columns (code + name, full description on hover); ticked ones are highlighted.

## v3.1.0 — 8 Nov 2026

- Procurement (QS CRM v3) starts: new Procurement menu with Suppliers and Review queue.
- Suppliers: own supplier database with IDs SUP-0001 …, country, city, sourcing zone (1 Brunei · 2 Borneo · 3 MY/SG · 4 China/Vietnam · 5 other), material categories (23, mapped to the masterlist), specialty, contacts and verification (Unverified → Checked → Verified / Failed). Search and filter by category, zone, country, verification and status; Excel export (Suppliers, Contacts and a Discovery sheet that imports again).
- Supplier card: contacts with one-click Email (Roundcube compose, To: filled), WhatsApp (mobiles only) and Call buttons; history of every change. Mark Verified / Failed with a note; Inactive or Blacklisted (with a reason) instead of deleting.
- Review queue: import a discovery CSV / sheet (17 columns), the "Discovery (import)" sheet of an RFQ send list, or the Gemini supplier directory. Rows are checked automatically — format, phone numbers by country, free-mail and platform-only notes, mail server (MX) and website (A) by free DNS lookups, duplicates against the database and the file — then you approve, merge into an existing supplier, or reject. Rows that pass the checks are saved as Checked, the rest as Unverified.
- Duplicate check on every new supplier (same email, phone, company web / email domain, or name + country): you choose to merge or keep both.
- Company & settings (admin, under your name): company and letterhead details with logo upload (resized; a copy goes to Drive), test print of the letterhead, approval-pack addressee (default Quantity Surveyor, qs@arzabrunei.com), Brunei public holidays for RFQ reminders, and the category list.
- Database: new tables suppliers, supplier_contacts, categories, supplier_categories, discovery_candidates, settings (+ lists for urgency classes, statuses, holidays). Applied by the Database workflow after merge.
- Apps Script (Code.gs) changed: new procUpload action stores procurement files (now the logo) in Drive › Procurement. Paste Code.gs in Apps Script and Deploy › Manage deployments › Edit › New version. Without it everything else works; only the Drive copy of the logo is skipped.

## v2.3.0 — 7 Nov 2026

- New header: one line, grouped menus — Dashboard · Tenders · Contract (Rationalized BQ, As-built) · Pricing (BQ Library, Masterlist) · Reports. On small screens the menu folds into a ☰ button.
- Profile menu (top right): your initials, "Welcome, <name>" and your role. It holds My profile, Team & access (admin), What's new and Sign out.
- My profile: full name, display name (shown in "Welcome, …"), designation (pre-fills approvals), phone, change password. Email, role and member-since are shown.
- "Users" renamed Team & access, now with a Designation column, so it is not confused with your own account settings.
- Footer: connection status (● Connected · Supabase / read only / read-only file), date and time, and the version button — more room in the header.
- Sign-in reliability: the Supabase and Excel libraries are now served from this site (vendor/), with the public CDN only as a fallback. If they still cannot load, the sign-in page says what to do instead of "Supabase library not loaded".
- Reports: status pipeline bars show the value only (B$), the record count moves to the label below (e.g. Won (3)); rounded axis (0, 250k, 500k …); each status and each month has its own colour.
- Masterlist: short column titles (full sheet header on hover), wider description, compact number columns, long "Priced in" / keywords / source cut to one line with the full text on hover.
- Dashboard: titles and descriptions on one line (full text on hover). BQ Library: compact client, source and unit columns.
- Polish: larger page titles, coloured KPI accents, row hover, focus rings, rounder cards and buttons.
- Sign-in page simplified: the Connection settings link and the "Open QS_CRM_DB.xlsx" read-only file option are removed (the connection is set in config.js; everyone signs in).
- Database: new profile fields + crm_setprofile (applied automatically by the Database workflow on merge). No Apps Script change.

## v2.2.0 — 7 Nov 2026

- v2 complete.
- BQ Library (new page): search every priced BQ line of every tender — tendered BQ and the approved contract revision — by words (-word excludes), unit, client, type, status, year and source.
- Rate history per unit: lines, tenders, min, median, average, max, latest (which tender, when), won average and contract (rationalized) average; by client; rate-over-time chart with won / lost / contract points; Excel export.
- Masterlist (new page): the ARZA Tender Pricing Masterlist Google Sheet, read only — Rates (build-ups, net and all-in) and Resources (prices with confidence grade A / B / C); search and filter by trade; History opens the BQ Library for similar items.
- Dashboard (new page): open and submitted pipeline, won value after rationalization, win rate, tenders closing in 30 days, revisions awaiting approval, tendered vs contract by client, won projects with their as-built position.
- Apps Script changed: paste the new Code.gs, run setMasterlist() once with the masterlist link, then Deploy › Manage deployments › Edit › New version.
- Database: run automatically by the Database workflow (new crm_library and crm_dashboard functions).

## v2.1.1 — 6 Nov 2026

- Supabase new API keys: publishable key (sb_publishable_…) in config.js; secret key (sb_secret_…) in the Apps Script file service (legacy anon / service_role keys still work).
- Project URL pasted with /rest/v1/ at the end is corrected automatically (app and setSupabase()).
- Fixed: one-time import of the QS CRM DB sheet failed with "DELETE requires a WHERE clause" on Supabase — run the new schema.sql once.
- README and config.js: current Supabase menu names (Connect, Data API, API Keys).

## v2.1.0 — 6 Nov 2026

- Data moved to Supabase (PostgreSQL). Google Drive keeps the files; Google Sheets stays for the pricing and inventory masterlists.
- Own accounts: everyone signs in with email and password. Forgot password sends a reset link; change it under My account (click your name).
- Roles: admin (users + everything), qs (all changes), viewer (read only — for ARZA management). Viewers see every page without edit buttons.
- Users page (admin): add accounts, set role, deactivate; one-time import of the QS CRM DB Google Sheet.
- Every rule is enforced in the database (lock, one draft revision, approved = locked, …); the activity log records who did what.
- Files go to Google Drive through the Apps Script file service, which checks the user's sign-in and role first.

## v2.0.0 — 6 Nov 2026

- v2 starts: Rationalized BQ page (top bar, between Tenders and As-built).
- Rationalized revisions R1, R2 … of the locked tendered BQ: start a draft as a copy of the tendered BQ (or the last approved revision), or import a rationalized priced workbook.
- Draft editor: change quantities and rates, omit items, add items, undo; live total against the base and against the tendered sum. One draft at a time.
- Changes: every line marked Qty / Rate / Qty & rate / Added / Omitted, by bill with totals; compare with the base revision or the tendered BQ.
- Approval record: date, for ARZA, for the client (name, designation, organisation), letter / document ref and the signed document (saved to the tender's Drive folder). The revision is then locked and becomes the contract BQ.
- Void the latest approved revision with a reason (kept on record, logged). The tendered BQ cannot be unlocked or replaced once revisions exist.
- Tender sum history: tendered → R1 → R2 … with change against the base and against tendered; also in the tender panel (BQ tab) and the register (contract sum under our sum).
- As-built: matched and priced against the contract BQ. Report 2 is now Tendered | Rationalized | As-Built | Diff qty | Diff % | Rate | Rationalized B$ | As-built B$ | Diff B$; omitted and added items flagged. Excel and PDF updated.
- Rationalization statement (PDF / Print) with both signature blocks, and Excel export of revisions, sum history, lines and changes.
- Google Sheet: the Revisions tab and the contract_sum / contract_rev columns are added automatically on the first call after updating Code.gs.

## v1.4.0 — 6 Nov 2026

- As-built module — v1 complete.
- Import Breakdown QTY: standard ARZA template and the old MOE Block D layout (SL NO / DESCRIPTION / TOTAL QUANTITY; "Total …" rows skipped). File saved to the tender's Drive folder.
- Refs matched to the tendered BQ (B.2.1.B, b2/1/b, "B.2.2-C & B.2.3-C", 4.1.1 …): Matched / Shared / Unmatched / VO?. Saved as named measure sets (As-built, Interim 1 …).
- Report 1 — As-Built BQ and Report 2 — Tendered vs As-Built (qty, %, B$ difference, over/under 10% flags), by bill with totals.
- Matching check: refs not in the BQ, VO? lines, BQ items not measured, shared measurements, unit differences.
- Export to Excel and PDF / Print (A4, ARZA logo, prepared / checked by).
- Standard Breakdown QTY template download.

## v1.3.1 — 5 Nov 2026

- Google Drive: tender files can go to a folder you choose (setDriveFolder in Apps Script); clearer message when Drive is not set up.
- Reports: charts with colour: value by type and records by client (donuts), status pipeline, records by closing month, largest priced records and bid outcomes by type (bars). Hover any bar or slice for the figures.
- Export (green) and Import (orange) buttons with icons.
- BQ import removed from the top bar (same as the Import button).

## v1.3.0 — 5 Nov 2026

- Import: create a tender straight from a priced workbook (.xlsx). Tender details, our sum and every BQ line are read and shown for checking before saving; the file is stored in Google Drive.
- Tender details: Upload file to the tender's Drive folder (can also replace the tendered BQ when not locked) and Open folder.
- Theme switch is now a single icon: Auto / Day / Night.
- Full-screen button beside × on the tender panel; Shift+click pops the tender out in its own window.
- Type cards (Tender, Quotation, Sub-contract quote, Supply quote, Internal estimate) with count, value and results; the KPI row follows the filters.
- New type: Internal estimate (pricing for internal use only).
- Reports page: by type, status pipeline, by client and bid results, with Excel export. The BQ import menu opens the importer.
- BQ item ID scheme: plain-language help with examples; the importer sets it for you.

## v1.2.0 — 4 Nov 2026

- ARZA favicon (browser tab and phone home screen).
- ARZA SDN BHD logo in the top bar and on the sign-in page, with ARZA QS CRM SYSTEM centred below it.
- Colours matched to the ARZA logo blue.
- New sign-in background: deep ARZA blue with a fine blueprint grid and the logo's rings.
- Auto / Day / Night theme switch beside Sign out (Auto follows your device).
- Footer: QS CRM ARZA SDN BHD in bold.

## v1.1.0 — 4 Nov 2026

- New sign-in page: ARZA QS CRM SYSTEM, version shown below; top bar hidden until you sign in.
- Top bar: "Welcome, Gemz" with today's date and time.
- Version button with this change log.
- Footer: QS CRM ARZA SDN BHD — Powered by Darkwiz Lab 2026.
- Cancel buttons beside Save changes and Save result.
- Faster saving: one server call per save (was two); save + lock BQ in one call.
- Clearer message when the web app cannot be reached.

## v1.0.0 — 4 Nov 2026

- Tender register: T01–T10 loaded, search, filters, sort, Excel export.
- Add / edit tenders, status, Lock BQ at submission (unlock needs a reason).
- Bid result: winner, winning sum, % difference, source.
- BQ summary per bill checked against our sum; activity log.
- Read-only mode from QS_CRM_DB.xlsx.

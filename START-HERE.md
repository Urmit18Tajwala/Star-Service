# Star Service Hub

The POS runs in plain HTML, CSS and JavaScript. The interface uses an original Star Service design and follows the reference workflows for repair shortcuts, customer search and device coverage. All demo details are fictional.

## Open the demo

Open **index.html**. Choose **Open staff portal** to open the deployed Apps Script app and record sales in Google Sheets. Choose **Try the demo** to practise with sample staff code **1001** or **1002**. Demo records reset on reload.

For GitHub Pages, publish this repository's top level on **main → / (root)**. The homepage is **index.html** and the practice checkout is **demo.html**.

## Set up private Google Sheets storage

1. Create a **new, blank Google Sheet** under the shop's Google account. Leave general access **Restricted**. In the spreadsheet, open **Extensions → Apps Script**.
2. Replace the contents of **Code.gs** with `google-sheets/Code.gs`. Add an HTML file named **Index** and paste in the supplied `google-sheets/Index.html`.
3. In Apps Script, click **Services → + → Google Sheets API → Add**. If you use a standard Google Cloud project, enable the Google Sheets API there too. The packaged manifest is available for deployment with tools that upload Apps Script projects.
4. Select **setupWorkbook_** in the editor and click **Run**. Authorize the script using the account that owns the sheet. It creates ten named tabs and formats the headers and identifier fields. It checks existing headers and skips existing data. Leave the tab names and first-row headers in place.
5. Add your first staff row directly to **Staff**. Use a unique four-digit code as text, leave the email blank or keep the existing value, enter a display name, a role (`owner`, `manager` or `staff`), and `TRUE` for active. Example row with fictional details:

   | code | email | name | role | active |
   |---|---|---|---|---|
   | 1001 |  | Shop owner | owner | TRUE |

6. Add a few sample products to **Products**. Keep SKU and barcode as text. Each SKU should be unique. Enter prices in whole cents. A physical item uses kind `product`; an untracked service uses `service`.

   | sku | barcode | name | category | price_cents | stock | reorder | kind |
   |---|---|---|---|---:|---:|---:|---|
   | CASE | 1000001 | Phone case | Accessories | 2495 | 6 | 2 | product |
   | KEY | | Standard key cut | Services | 1200 | 0 | 0 | service |

7. Replace **Code.gs** and **Index.html** with the updated files. In Apps Script choose **Deploy → Manage deployments → Edit**, then select **New version**, **Execute as me**, and **Who has access → Anyone** (including people without Google accounts). Update the existing deployment to keep the same URL. Keep the workbook itself Restricted and leave the `BOOK_ID` script property in place. This version does not use `SHOP_KEY_SHA256`. Open the web app and enter an active four-digit staff ID.

8. On the Apps Script web app, create a test customer, repair and coverage record. Record one sample cash sale and one sample card sale. Check **Sales**, **SaleItems**, **StockMovements** and **Products**. Confirm the approved staff account can open the portal and an inactive or wrong staff ID is refused. Clear sample entries on a copy or create a fresh workbook before entering real business records.

[Apps Script web apps](https://developers.google.com/apps-script/guides/web) · [Advanced Sheets service](https://developers.google.com/apps-script/advanced/sheets)

## Operating scope

- The Apps Script URL runs the connected app. The static GitHub Pages files run the demo. This version uses a shared URL and a four-digit staff ID. Anyone who knows a valid ID can act as that cashier. Keep IDs private. Eight failed attempts within five minutes pause new sign-ins for everyone until that window ends. The portal limits every session to cashier permissions. Owners review store-wide records in the private workbook.
- Checkout records cash or payment confirmed outside the app on a separate EFTPOS terminal. It uses whole-cent prices and applies nearest-five-cent rounding to the cash total. Receipts are basic sale records. Integrated EFTPOS, GST tax invoicing, refunds, customer editing, part allocation and external repair-provider workflows are outside this version.
- The new tabs are a fresh storage layout. The earlier workbook and project are separate. Products and staff are administered from the private workbook. For stock integrity, avoid changing stock or reordering rows while staff are checking out. Use a single Apps Script project for writes. The script guards concurrent writes and sends each sale's rows and stock changes as a single batch.
- `node tools/build-google.mjs` regenerates the self-contained Apps Script HTML after you edit the source. Update Index in Apps Script and deploy a new version to publish changes.

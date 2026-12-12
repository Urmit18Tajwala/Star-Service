# Star Service Hub

The POS runs in plain HTML, CSS and JavaScript. The interface uses an original Star Service design and follows the reference workflows for repair shortcuts, customer search and device coverage. All demo details are fictional.

## Open the demo

Open **site/index.html** in a modern browser. Try **1001** for the demo owner or **1002** for the demo cashier. Checkout, receipts, inventory, customers, repairs, coverage, key cutting and sales history are available with sample data. Data resets on reload. For the public demo at the shorter GitHub Pages URL, upload the top-level **index.html** and the **site/** folder together to the root of your Star-Service repository. In **Settings → Pages**, choose **Deploy from a branch → main → / (root)**. The top-level page forwards visitors to **site/**. Keep the Google Sheets deployment files separate from the public upload.

## Set up private Google Sheets storage

1. Create a **new, blank Google Sheet** under the shop's Google account. Leave general access **Restricted**. In the spreadsheet, open **Extensions → Apps Script**.
2. Replace the contents of **Code.gs** with `google-sheets/Code.gs`. Add an HTML file named **Index** and paste in the supplied `google-sheets/Index.html`.
3. In Apps Script, click **Services → + → Google Sheets API → Add**. If you use a standard Google Cloud project, enable the Google Sheets API there too. The packaged manifest is available for deployment with tools that upload Apps Script projects.
4. Select **setupWorkbook_** in the editor and click **Run**. Authorize the script using the account that owns the sheet. It creates ten named tabs and formats the headers and identifier fields. It checks existing headers and skips existing data. Leave the tab names and first-row headers in place.
5. Add your first staff row directly to **Staff**. Use a unique four-digit code as text, the exact Google account email, a display name, a role (`owner`, `manager` or `staff`), and `TRUE` for active. Example row with fictional details:

   | code | email | name | role | active |
   |---|---|---|---|---|
   | 1001 | owner@example.com | Shop owner | owner | TRUE |

6. Add a few sample products to **Products**. Keep SKU and barcode as text. Each SKU should be unique. Enter prices in whole cents. A physical item uses kind `product`; an untracked service uses `service`.

   | sku | barcode | name | category | price_cents | stock | reorder | kind |
   |---|---|---|---|---:|---:|---:|---|
   | CASE | 1000001 | Phone case | Accessories | 2495 | 6 | 2 | product |
   | KEY | | Standard key cut | Services | 1200 | 0 | 0 | service |

7. In Apps Script choose **Deploy → New deployment → Web app**. Choose **Execute as me**. Start with access **Only myself** to test the owner account. Open the generated web app URL and enter the owner's staff code. For staff on the same Google Workspace domain, use the domain-only deployment option if available and test from a separate staff account. The application requires Google's active-user email and an exact match to the code and email on **Staff**. If Google does not disclose the email under your deployment policy, access is denied. Keep staff without an available verified identity off the live deployment. Staff do not need direct Sheet access for an execute-as-owner deployment that can identify them.
8. On the Apps Script web app, create a test customer, repair and coverage record. Record one sample cash sale and one sample card sale. Check **Sales**, **SaleItems**, **StockMovements** and **Products**. Confirm the approved staff account can open the portal and an unapproved account or wrong code is refused. Clear sample entries on a copy or create a fresh workbook before entering real business records.

[Apps Script web apps](https://developers.google.com/apps-script/guides/web) · [Google account availability](https://developers.google.com/apps-script/reference/base/session) · [Advanced Sheets service](https://developers.google.com/apps-script/advanced/sheets)

## Operating scope

- The Apps Script URL runs the connected app. The static GitHub Pages files run the demo. This version uses the signed-in Google account instead of the earlier planned Firebase sign-in.
- Checkout records cash or payment confirmed outside the app on a separate EFTPOS terminal. It uses whole-cent prices and applies nearest-five-cent rounding to the cash total. Receipts are basic sale records. Integrated EFTPOS, GST tax invoicing, refunds, customer editing, part allocation and external repair-provider workflows are outside this version.
- The new tabs are a fresh storage layout. The earlier workbook and project are separate. Products and staff are administered from the private workbook. For stock integrity, avoid changing stock or reordering rows while staff are checking out. Use a single Apps Script project for writes. The script guards concurrent writes and sends each sale's rows and stock changes as a single batch.
- `node tools/build-google.mjs` regenerates the self-contained Apps Script HTML after you edit the source. Update Index in Apps Script and deploy a new version to publish changes.

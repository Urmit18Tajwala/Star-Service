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

7. Prepare your shop browser and deploy the staff portal:

   - Run `node tools/create-shop-key.mjs` from the project folder on your Mac. It prints a private **shop access key** and a separate **SHA-256 value**. Save the key securely. Keep it out of GitHub and the workbook.
   - In Apps Script, open **Project Settings → Script properties → Add script property**. Enter `SHOP_KEY_SHA256` as the property name and paste only the **SHA-256 value** into its value. Leave your existing `BOOK_ID` property in place.
   - In Apps Script, replace **Code.gs** and **Index.html** with the updated files. Save, then open **Deploy → Manage deployments → Edit**. Select **New version**, **Execute as me**, and **Who has access → Anyone**, if your Google account or organisation offers anonymous deployment. Update the existing deployment to keep the same staff portal URL. The workbook itself stays private.
   - On a trusted shop browser, open the portal. Expand **Set up this shop browser**, enter the private shop access key, then enter an active staff ID and select **Sign in**. The browser remembers the key when its storage is available. Subsequent staff sign-ins on that browser need only a four-digit ID. Use **Forget saved access key** to clear it from the browser. To revoke the key across all browsers, generate a new one and replace the script property.

8. On the Apps Script web app, create a test customer, repair and coverage record. Record one sample cash sale and one sample card sale. Check **Sales**, **SaleItems**, **StockMovements** and **Products**. Confirm the approved staff account can open the portal and a browser without the access key and an inactive or wrong staff ID are refused. Clear sample entries on a copy or create a fresh workbook before entering real business records.

[Apps Script web apps](https://developers.google.com/apps-script/guides/web) · [Advanced Sheets service](https://developers.google.com/apps-script/advanced/sheets)

## Operating scope

- The Apps Script URL runs the connected app. The static GitHub Pages files run the demo. This version uses a trusted shop browser and the staff ID. A staff ID attributes a sale to the selected profile. It does not prove personal identity on a shared terminal. The portal limits every checkout session to cashier permissions. Owners review store-wide records in the private workbook.
- Checkout records cash or payment confirmed outside the app on a separate EFTPOS terminal. It uses whole-cent prices and applies nearest-five-cent rounding to the cash total. Receipts are basic sale records. Integrated EFTPOS, GST tax invoicing, refunds, customer editing, part allocation and external repair-provider workflows are outside this version.
- The new tabs are a fresh storage layout. The earlier workbook and project are separate. Products and staff are administered from the private workbook. For stock integrity, avoid changing stock or reordering rows while staff are checking out. Use a single Apps Script project for writes. The script guards concurrent writes and sends each sale's rows and stock changes as a single batch.
- `node tools/build-google.mjs` regenerates the self-contained Apps Script HTML after you edit the source. Update Index in Apps Script and deploy a new version to publish changes.

# Managing your shop (no code needed)

Open **`https://your-domain/admin/`** and sign in. Nothing you do here requires a developer or a redeploy:
changes are live for visitors within a few minutes (immediately for you).

## Products tab

| I want to... | Do this |
|---|---|
| **Add a product** | *Add product*. Fill in name, category, description, ingredients, at least one size with its price, and photos. *Save product*. |
| **Change a price** | *Edit* next to the product, change the number, *Save product*. |
| **Hide a product** (out of season, sold out) | Switch **Visible** off in the table. It disappears from the shop at once and stays in your list. Switch it on to bring it back. |
| **Feature a product on the home page** | Switch **Featured** on. |
| **Change the order products appear in** | Use the ↑ ↓ arrows. (Not available while a search is active.) |
| **Copy a similar product** | *Duplicate*. It opens as a hidden draft with a new name; adjust and save, then switch Visible on. |
| **Delete a product** | *Delete* and confirm. This is permanent (its photos are removed too). If you may want it back, hide it instead. |
| **See it on the site** | *View*. |

### Good to know

* **Prices** are whole dinars, digits only: `3400`.
* **Sizes:** a product can have several (Box of 6, Box of 12...). Customers see the lowest as "From ...". You can rename a size later; customers' carts stay valid.
* **Web address (ID):** created from the name when you add the product (`rose-pistachio-bar`). It is fixed afterwards so links, Google results and WhatsApp shares never break.
* **Photos:** upload straight from your phone, any size. Each is shrunk and converted automatically (a 6 MB photo becomes a ~75 KB web image). The **first photo is the main one**; use ↑ ↓ to reorder. Describe the photo in the box (helps visually impaired visitors and Google).
* **Ingredients:** always list allergens (milk, nuts, gluten...).
* A product without a photo shows the brown placeholder.

## Categories tab
Add, rename, reorder categories. A category that still contains products cannot be deleted (you will be told). Empty categories are not shown to customers.

## Box builder tab
Everything on the "Create a box" page: the **boxes** (base price), **sizes** (number of pieces and extra price) and **bonbons** (price each). Switch **Available** off to hide an option without deleting it. Changes save when you leave a field.

## Settings tab (owner only)
WhatsApp number (digits with country code, e.g. `213550123456`: **orders arrive here**), phone, e-mail, Instagram, location, opening-hours text, **home delivery fee**, and the payment methods customers can choose.

## Who can do what

| | Owner | Editor |
|---|---|---|
| Products, categories, box builder, photos | yes | yes |
| Settings (WhatsApp number, fees) | yes | no |

Adding or removing people is done in Supabase (see SETUP.md step 4.6). Anyone you remove loses access immediately.

## If something looks wrong

* *"Your account is not allowed to do that"*: you are an editor trying to change Settings, or your access was removed.
* *"Your session expired"*: sign in again.
* A change does not show on the shop: visitors who opened the site in the last 5 minutes may still see their saved copy. Refresh after a few minutes.
* Google and WhatsApp link previews update after the next site build (automatic if you set up the build hook, SETUP.md §5).

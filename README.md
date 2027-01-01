# formhint for Google Tag Manager

A tag template that adds [formhint](https://formhint.com/) to a site through Google Tag Manager, without touching the site's code. The street field starts suggesting streets with their postcode and town in 200+ countries and territories, and a pick fills in the rest. When the customer leaves a field, a short note points out an address whose parts don't fit together, an email address that can't receive mail, a phone number its country doesn't have, or a name that looks like keyboard mash. For a typing slip in the city, the street, the email's domain or the name, and for a wrong postcode, the note offers the right one as a button. Once the @ is typed, the email field lists gmail.com and the usual mailbox services of the country.

The notes never change what the customer typed and never stop the form from being sent. formhint is free: the tag needs an API key, which takes a minute to create.

## Install

If the template is listed in the [Community Template Gallery](https://tagmanager.google.com/gallery/), add it from there: in Tag Manager open **Templates**, click **Search Gallery** and look for formhint.

Otherwise import the file:

1. Download [`template.tpl`](https://raw.githubusercontent.com/formhint/formhint-gtm/main/template.tpl).
2. In Tag Manager, open **Templates** and click **New** under Tag Templates.
3. In the Template Editor, open the menu at the top right, choose **Import** and pick the file.
4. Click **Save**.

## Set up the tag

1. Create a free account at [formhint.com](https://formhint.com/register/), create an API key and add your site's domain to it. The key is public by design: it is answered only for pages on the domains you list.
2. In Tag Manager, open **Tags**, click **New** and pick **formhint Address Autocomplete** as the tag type.
3. Paste the key and choose how the tag finds your form's fields (see below).
4. Under **Triggering**, pick **All Pages**. On a page without a form the widget does nothing. To load it only where the forms are, use a Page View trigger limited to those pages instead.
5. Check it in **Preview**, then **Submit** and **Publish** the container.

Use one formhint tag per page. A second one is ignored, because the widget is loaded once.

## Finding the fields

**Find them automatically** is the default. It works where the form's fields carry the standard `autocomplete` names (`address-line1`, `postal-code`, `address-level2`, `address-level1`, `country`, and `name`, `given-name`, `family-name`, `organization`, `email`, `tel`), as the checkouts of most shop platforms do, or `data-formhint` marks. Billing and shipping blocks in one form stay apart.

**Name them by CSS selector** is for every other form. Give a selector for each field the form has:

| Setting | Example | |
| --- | --- | --- |
| Street | `#billing_street` | The address suggestions need it. Whole addresses may be typed into it. |
| House number | `#billing_house_number` | Without it, the house number stays in the street field. |
| Postcode | `#billing_zip` | |
| City | `#billing_city` | |
| State or province | `#billing_state` | An input or a list. Filled only where the address data has a state. |
| Country field | `#billing_country` | Only a field whose value is a two-letter country code. |
| Email, Phone, First name, Last name, Full name, Company, IBAN | `input[name="email"]` | Checked when the customer leaves the field. |
| "Use my location" button | `#use_my_location` | Lists the streets around the customer, once they allow their location. |

For a billing and a shipping block, list both in one selector: `#billStreet, #deliveryStreet`. Each street takes the fields nearest to it. A form that is drawn later, or drawn again as the checkout updates, is picked up too.

To find a selector, right-click the field in your browser, choose **Inspect** and look for its `id` or `name`. `document.querySelector('#billing_street')` in the console shows whether a selector finds the field.

## Other settings

| Setting | Default | |
| --- | --- | --- |
| Country | empty | Two-letter code of the country the form is filled for (`sk`, `cz`, `de`). Empty follows the form's own country field; a form without one gets the visitor's country, from their network. |
| Check the name, company, email and phone fields too | on | With automatic finding: the fields a form with an address names by `autocomplete`. A login form is left alone. |
| Language | English | The language of the notes: Czech, English, French, German, Hungarian, Polish, Romanian, Slovak or Spanish. A variable can give the two-letter code, for a site in several languages. |
| Show a note when the address doesn't fit together | on | Turn it off where the address data of a country is thin and the notes warn too often. The suggestions stay. |
| Show a note for throwaway email addresses | off | |
| Your own texts | none | Your words for a note, in place of the chosen language's. An empty text hides that note. See [Your own texts](#your-own-texts). |

## Your own texts

In the notes for a mistyped value, `{city}`, `{street}`, `{zip}`, `{email}` or `{name}` becomes a button with the one meant.

- Your own text for an unknown city, a street or a postcode also replaces the language's text with the right value. The value is then added after your words: `Is the postcode right? 040 01`. Word the note for the mistyped city, street or postcode too if you want a sentence there.
- Your own text for the name note turns the note for a mistyped name off, unless you word that one too. Mistyped names are looked up in ten European countries, with one more request per check. To turn only that off, give **Mistyped name** an empty text.

## What the tag does

The tag loads one script, `https://api.formhint.com/widget.js`, with the settings above in the script's address. That is the template's only permission: it injects scripts, and only this one. It reads no cookies, no data layer and nothing from the page.

The widget then looks for the fields, attaches to them and keeps watching for fields that appear later. It adds no fields to the form.

## What is sent to formhint

What a visitor types into the attached fields is sent to `api.formhint.com`, so the API can suggest addresses or check an address, an email address, a phone number, an IBAN or a name. When a visitor uses a "use my location" button and allows their location, that point is sent to name the streets around it. The API uses this only to answer the request. It is not stored and is never written to a log.

The widget sets no cookies and stores nothing in the browser. If your consent setup holds the tag back until a visitor accepts cookies, those who decline get no suggestions.

See the [terms of use](https://formhint.com/terms/) and the [privacy policy](https://formhint.com/privacy/).

## Troubleshooting

| What you see | Why | Fix |
| --- | --- | --- |
| No suggestions, 403 in the browser console | The key isn't allowed on this domain. | Add the domain to the key in the formhint dashboard. |
| No suggestions, 401 | The key is mistyped or was deleted. | Copy it again from the dashboard. |
| The tag shows as failed in Preview | The key is empty, or the script could not be loaded. | Fill in the key. If your site sends a Content Security Policy, allow `https://api.formhint.com` in `script-src` and `connect-src`. |
| Nothing happens on the form | The fields were not found. | Switch to **Name them by CSS selector**, or check the selectors. A selector the browser can't read is named in the console. |
| Nothing happens, and a country field is named | Its values are not two-letter codes. | Leave **Country field** empty and set **Country**. |
| No widget for some visitors | Their browser blocks Tag Manager. | Where you can edit the pages, load the script there: see the [setup guide](https://formhint.com/demo/). |

## Development

`template.tpl` is the source. Change it in Tag Manager's Template Editor (import it, edit, run the **Tests** tab, export it again) or by hand, then run the checks here:

```sh
npm install
npm test
```

They check that the file is whole and within the gallery's rules, that the code keeps to what sandboxed JavaScript understands, and they run the scenarios of the Tests tab against stand-ins for the sandbox's APIs. Tag Manager's own sandbox is stricter than the stand-ins, so run the Tests tab in the Template Editor before a release too.

## Releasing

1. Commit the changed `template.tpl`.
2. Add that commit's SHA with its change notes at the top of `versions` in `metadata.yaml`, and commit that.

The Community Template Gallery picks a new version up from `metadata.yaml`, usually within a few days.

## License

[Apache License 2.0](LICENSE)

# How to Get a Shopify Access Token with cURL

This guide explains the basic Shopify OAuth flow for getting an access token using `curl`.

The process has three main steps:

1. Open the Shopify authorization URL in your browser.
2. Copy the temporary `code` from the redirect URL.
3. Exchange that `code` for an access token using a `curl` POST request.

> Do not commit your client secret, access token, or authorization code to GitHub or share them publicly.

---

## What You Need

Before starting, collect these values:

| Value | Where to find it |
|---|---|
| `SHOPIFY_STORE_URL` | Your Shopify store URL, for example `your-store.myshopify.com` |
| `CLIENT_ID` | Your Shopify app client ID from the Shopify developer dashboard |
| `CLIENT_SECRET` | Your Shopify app client secret from the Shopify developer dashboard |
| `REDIRECT_URI` | The redirect URI configured for your app, for example `http://localhost` |

---

## Step 1: Visit the Shopify Authorization URL

Open a browser and go to this URL:

```text
https://SHOPIFY_STORE_URL/admin/oauth/authorize?client_id=CLIENT_ID&redirect_uri=REDIRECT_URI
```

Example format:

```text
https://your-store.myshopify.com/admin/oauth/authorize?client_id=your_client_id_here&redirect_uri=http://localhost
```

---

## Step 2: Copy the `code` from the Redirect URL

Shopify redirects you to your `redirect_uri`.

If your redirect URI is `http://localhost`, the browser may show an error or blank page. That is okay.

The important part is the URL in your browser address bar.

It will look something like this:

```text
http://localhost/?code=TEMPORARY_CODE&hmac=...&host=...&shop=...&timestamp=...
```

Copy the value after `code=`.

For example, from this:

```text
http://localhost/?code=abc123&hmac=example&host=example&shop=your-store.myshopify.com&timestamp=1234567890
```

The code is:

```text
abc123
```

This code is temporary and will expire, so use it quickly.

---

## Step 3: Exchange the Code for an Access Token

Use `curl` to make a POST request to Shopify:

```bash
curl -X POST "https://SHOPIFY_STORE_URL/admin/oauth/access_token" \
  -H "Content-Type: application/json" \
  -d '{
    "client_id": "CLIENT_ID",
    "client_secret": "CLIENT_SECRET",
    "code": "TEMPORARY_CODE"
  }'
```

Replace:

- `SHOPIFY_STORE_URL` with your store URL
- `CLIENT_ID` with your app client ID
- `CLIENT_SECRET` with your app client secret
- `TEMPORARY_CODE` with the code from the redirect URL

---

## Example with Placeholders

```bash
curl -X POST "https://your-store.myshopify.com/admin/oauth/access_token" \
  -H "Content-Type: application/json" \
  -d '{
    "client_id": "your_client_id_here",
    "client_secret": "your_client_secret_here",
    "code": "temporary_code_from_redirect_url"
  }'
```

---

## What the Response Looks Like

If successful, Shopify returns JSON similar to this:

```json
{
  "access_token": "shpat_example_access_token",
  "scope": "read_products,write_products"
}
```

The `access_token` is the value you use when making authenticated Shopify Admin API requests.

---

## Using the Access Token

Once you have the access token, you can call Shopify Admin API endpoints like this:

```bash
curl -X GET "https://SHOPIFY_STORE_URL/admin/api/2025-01/shop.json" \
  -H "X-Shopify-Access-Token: ACCESS_TOKEN" \
  -H "Content-Type: application/json"
```

Replace `ACCESS_TOKEN` with the token from the previous step.

---

## Common Issues

### The localhost page does not load

That is normal if you do not have a local server running.

You only need the `code` value from the URL in the browser address bar.

### The code does not work

The code may have expired. Repeat Step 1 and Step 2 to get a new code.

### Shopify says the redirect URI is invalid

Make sure the redirect URI in your Shopify developer dashboard exactly matches the `redirect_uri` in the authorization URL.

For example, these are different:

```text
http://localhost
http://localhost/
```

Use the exact same value everywhere.

---

## Security Notes

Never share or commit:

- Your client secret
- Your access token
- Your temporary authorization code

If any of these are exposed, rotate the secret or token in your Shopify developer dashboard.

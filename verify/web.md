# Websites and web apps

Needs a real browser you can drive, such as [open-browser-use](https://github.com/max1874/open-browser-use); the calls below are its helpers. A page that returns 200 has not been used yet.

- **Run it** locally or on staging. On production, only read.
- **Sign in** with a test account. For anything about who can see what, use two accounts in separate sessions.
- **Every changed page** at phone and desktop width, light and dark, then put them back:

```python
cdp("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=2, mobile=True)
cdp("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark"}])
print(js("document.documentElement.scrollWidth > innerWidth"))   # True: the page scrolls sideways
cdp("Emulation.clearDeviceMetricsOverride"); cdp("Emulation.setEmulatedMedia", features=[])
```

- **Also try**: reload in the middle, the browser's back button, opening the address directly in a new tab, submitting twice quickly, and the keyboard alone (Tab, Return, Escape).
- **After a save**, reload and read it again, and read the record from the server.
- **Left behind**: the server's log since the start time, and requests the page failed to load:

```python
print(js("performance.getEntriesByType('resource').filter(r => r.responseStatus >= 400).map(r => [r.responseStatus, r.name])"))
```

| What you see | Check |
| --- | --- |
| The old page | A cached file or a service worker. Compare the build the page loaded with the one you made |
| A click does nothing | Something covers it (a banner, a dialog), or the page is still loading its script |
| It works for you alone | You are signed in as an administrator. Use an ordinary test account |

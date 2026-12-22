Copper for Chrome (Cu<sub>4</sub>Cr) CoAP user-agent
====================================================

Implements [RFC7252](http://tools.ietf.org/html/rfc7252)

A Manifest V3 Chrome extension to browse the Internet of Things
---------------------------------------------------------------

Modern Chrome no longer supports Chrome Apps or Manifest V2 extensions. This
build merges the former Copper Chrome App into the extension and uses a small
local Native Messaging host for raw UDP sockets.

### Requirements

* A current Google Chrome/Chromium with Manifest V3 support (verified on
  Chrome 159; older MV3-capable builds also work). Developer mode must be
  enabled to load the unpacked extension.
* Python 3 available on the command line. On Windows, `install.bat` tries
  `py -3` first and then `python`. On Linux/macOS, `install.sh` tries
  `python3` and then `python`. Only the Python standard library is used;
  no `pip` packages are needed.
* No Node.js, compiler, or administrator rights are required. On Windows the
  installer writes one value under `HKCU` (current user only). On Linux/macOS
  it writes a manifest under the current user's Chrome config directory.
* Network/firewall must allow UDP traffic to the target CoAP host and port.

### Installation directory

* Unpack the repository into a **permanent, user-writable** directory, for
  example `%USERPROFILE%\Copper4Cr` or `D:\my_study\Copper4Cr`. Avoid
  `Program Files` and other admin-protected locations.
* Chrome stores absolute paths for the unpacked extension and for the native
  host manifest. **Do not move or rename the folder after installation.** If
  you do, re-run `install.bat` / `install.sh` and reload the extension.
* Spaces in the path are fine. Prefer a short path without `%`, `&`, `^`, `!`
  or non-ASCII characters, because `install.bat` is a batch script.
* Do not edit the generated `native_host/udp_bridge.cmd` or
  `native_host/com.copper.udpbridge.json` by hand; re-run the installer instead.

### Installation

1. Clone the [repository](https://github.com/mkovatsc/Copper4Cr.git) or
   [download the ZIP](https://github.com/mkovatsc/Copper4Cr/archive/refs/heads/master.zip)
   and unpack it.
2. Run `install.bat` (Windows) or `install.sh` (Linux/macOS).
   * Creates the `shared` links.
   * Generates `native_host/com.copper.udpbridge.json`.
   * Registers the `com.copper.udpbridge` Native Messaging host with Chrome.
   * On Windows this writes to
     `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.copper.udpbridge`.
     Run the batch file from a normal terminal if your IDE/tool sandbox blocks
     `reg.exe`.
3. Open `chrome://extensions/`, enable **Developer mode**, click
   **Load unpacked**, and select the `extension` folder. Do **not** load the
   `app` folder; it is kept only for reference.
4. Restart Chrome if it was running when the native host was registered.
5. Click the Cu icon in the toolbar and enter a CoAP URL, for example
   `coap://californium.eclipseprojects.io/`.

The extension ID is fixed by the `key` in `extension/manifest.json`, so the
Native Messaging host allowlist does not need to be edited after loading.

### Troubleshooting

* `Error 13: Error while binding socket: Specified native messaging host not found.`
  means the Native Messaging host was not registered or Chrome was not restarted.
  Re-run `install.bat` / `install.sh` and restart Chrome.
* `Python 3 is required to install the Copper UDP native messaging host.`
  means Python was not found. Install Python 3, enable **Add python.exe to
  PATH** on Windows, and verify with `py -3 --version` (Windows) or
  `python3 --version` (Linux/macOS).
* If the repository folder was moved or renamed, re-run the installer and
  reload the extension; the generated native host manifest contains absolute
  paths.
* CoAP uses UDP. Make sure your network/firewall allows UDP traffic to the
  target host and port.

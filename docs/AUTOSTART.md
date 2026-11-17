# Starting the server automatically

The server finds its config from its own location (`local/config.json` next to `server/`), so it doesn't matter which folder it starts in. Pick the recipe for the computer that runs it.

## Windows: a scheduled task at log-on

Run once in a normal (not admin) Command Prompt, with your own paths:

```bat
schtasks /Create /TN "KeyGrip" /SC ONLOGON /RL LIMITED /TR "\"C:\Path\To\Python\pythonw.exe\" -I \"C:\Path\To\KeyGrip\server\keygrip.py\""
```

`pythonw` runs it without a console window. To start it now without logging off: `schtasks /Run /TN "KeyGrip"`. To remove it: `schtasks /Delete /TN "KeyGrip" /F`.

Allow the port through Windows Firewall for your home network only (Private profile, local subnet).

## macOS: a LaunchAgent (untested so far)

Save as `~/Library/LaunchAgents/com.keygrip.server.plist`, with your own paths:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.keygrip.server</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/python3</string><string>-I</string>
    <string>/Users/you/KeyGrip/server/keygrip.py</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
```

Then: `launchctl load ~/Library/LaunchAgents/com.keygrip.server.plist`

## Linux: a systemd user service (untested so far)

Save as `~/.config/systemd/user/keygrip.service`:

```ini
[Unit]
Description=KeyGrip home theater remote
After=network-online.target

[Service]
ExecStart=/usr/bin/python3 -I %h/KeyGrip/server/keygrip.py
Restart=on-failure

[Install]
WantedBy=default.target
```

Then: `systemctl --user enable --now keygrip`. To keep it running while you're logged out: `loginctl enable-linger $USER`.

If you test the macOS or Linux recipe, please say so in an issue or pull request so the "untested" note can come off.

# Regen4 Space --- Product Requirements Document

**Project Name:** Regen4 Space\
**Description:** A project that transforms an Android device into a mini
server capable of running network-accessible services 24/7.\
**Version:** 1.0.0\
**Distribution:** CLI-only installation and startup through Termux\
**Project Directory:** `/root/data/data/com.termux/home/Regen4Space`\
**Runtime Environment:** `/root/data/data/com.termux`

------------------------------------------------------------------------

## 1. Product Overview

Regen4 Space is an Android-based mini-server platform designed to make
it practical to host and manage services directly from an Android
device.

The Android device runs Regen4 and its services. Other devices connect
to those services through the local network or through Cloudflare
Tunnel.

Regen4 is operated from the Termux command line. After installation, the
user starts the platform by entering:

``` bash
Regen4
```

The startup menu lets the user choose how services should be exposed:

``` text
1. Local
2. Cloudflare Tunnel
```

The platform must remain CLI-only for installation and startup. The
project may provide a browser-accessible management dashboard as part of
its service environment, but it must not require a separate Android GUI
application.

## 2. Product Goals

-   Turn a compatible Android device into a practical mini server.
-   Make common server runtimes and services manageable from one
    environment.
-   Support access from the local network and remote access through
    Cloudflare Tunnel.
-   Provide simple tools for terminal access, file management, logs, app
    installation, and system monitoring.
-   Keep installation and daily startup straightforward through Termux.
-   Provide a clean, modern, professional, and customizable management
    interface.

## 3. Core Operating Model

``` text
┌──────────────────────┐
│     Android Device   │
│                      │
│  Regen4 Space        │
│       │              │
│  Regen4 Service      │
│       │              │
│  Installed Services  │
└──────────┬───────────┘
           │
           │ Local Network
           │ or Cloudflare Tunnel
           ▼
┌──────────────────────┐
│    Other Devices     │
│  PC / Laptop / Phone │
│                      │
│  Browser / SSH / API │
└──────────────────────┘
```

-   **Android device:** Hosts Regen4 and the installed services.
-   **Regen4 service environment:** Manages runtimes, applications,
    processes, files, logs, network access, and monitoring.
-   **Other devices:** Connect to services using their local addresses
    or configured remote-access endpoints.

## 4. Installation and Startup

### 4.1 Requirements

-   Android device with Termux.
-   Network connectivity for installation and remote access.
-   Required storage permissions and dependencies configured by the
    installer.
-   Sufficient device resources for the services the user chooses to
    run.

### 4.2 Installation

The documented installation flow must be:

``` bash
git clone <REPOSITORY_URL>
cd Regen4Space
bash install.sh
```

`<REPOSITORY_URL>` is a placeholder and must be replaced with the
project's actual repository URL.

The installer should: - Check that it is running in a supported Termux
environment. - Check required dependencies and install missing
dependencies where appropriate. - Create the required Regen4
directories. - Set up configuration, runtime files, and executable
commands. - Register or create the `Regen4` command for convenient
startup. - Display clear success or failure messages. - Avoid silently
overwriting existing user configuration.

### 4.3 Daily Startup

The user starts Regen4 by entering:

``` bash
Regen4
```

The startup menu:

``` text
       REGEN4 SPACE
  Android Server Platform

  Select access mode:

  [1] Local Network
  [2] Cloudflare Tunnel

  [0] Exit

  Select:
```

-   **Local Network:** Starts the configured services for access from
    the local network and displays the relevant local address and ports.
-   **Cloudflare Tunnel:** Starts or connects the configured Cloudflare
    Tunnel and displays the available remote hostname when one is
    configured.
-   The selected mode must not imply that every installed service is
    automatically exposed. Remote exposure must follow the user's
    configured service and access rules.

## 5. Functional Requirements

### 5.1 Mini Linux Server

Regen4 must provide an environment for running common server runtimes
and services on Android through Termux.

Supported runtimes and server tools include: - Node.js - Python - PHP -
SSH - Nginx - Other compatible server-side tools and services

Requirements: - Users can install, start, stop, restart, and inspect
supported runtimes or services. - Each service should expose its status
and relevant port when available. - Services should be accessible
locally or remotely according to the selected access mode and
configuration. - Runtime and service errors should be available through
logs. - The platform must account for Android and Termux limitations; it
must not claim that Android guarantees uninterrupted 24/7 execution.

### 5.2 Remote Access

Regen4 must support two access methods:

**Local Network** - Allow supported services to be accessed by other
devices on the same network. - Show the device's relevant local address
and each service's port. - Clearly indicate when a service is not
listening on a network-accessible interface.

**Cloudflare Tunnel** - Provide integration with Cloudflare Tunnel for
remote access. - Allow the user to start and stop the tunnel. - Show
tunnel connection status and the configured public hostname. - Do not
expose services unless the user has configured them for remote access. -
Display actionable errors when the tunnel is unavailable or
misconfigured.

### 5.3 Built-in Terminal

Provide a built-in terminal interface that supports different CLI
presentation styles, similar to Windows CMD and Linux terminals.

Requirements: - Support interactive command input and output. - Provide
terminal sessions and a way to create additional sessions. - Include
clear-screen functionality. - Preserve readable command output and
common terminal formatting where supported. - Support common shell
commands available in the Termux environment. - Clearly communicate
command errors and session status. - Do not pretend to provide a full
Linux distribution when commands are actually running in the Termux
environment.

### 5.4 File Manager

Provide a file manager for browsing and managing files within permitted
storage locations.

Required operations: - Browse directories and files. - Copy and cut
files or folders. - Paste copied or cut items. - Create folders. -
Create files. - Upload files through the management interface. - Create
or rename items where supported by the implementation. - Delete files
and folders with an explicit confirmation.

Requirements: - Display the current path. - Show clear file and folder
names. - Handle permission errors and unavailable paths clearly. -
Prevent accidental destructive actions through confirmation. - Do not
bypass Android storage permissions.

### 5.5 Server Logs

Provide a simple server log viewer with a terminal-like presentation
inspired by the Windows terminal.

Requirements: - Display timestamped log entries where timestamps are
available. - Show service output, status messages, warnings, and
errors. - Support clearing the visible log view without deleting stored
log files. - Allow the user to select or filter logs by service where
supported. - Keep the newest entries easy to find. - Make errors
visually distinguishable without introducing excessive colors.

### 5.6 App Center

App Center is the central place to discover, install, update, and manage
supported applications and services.

Examples of applications and services: - 9Router - Nextcloud - n8n -
Other compatible community or self-hosted services

Requirements: - Provide an application search field. - Separate
installed applications from discoverable applications. - Provide an
install action for available applications. - Provide update actions for
installed applications when updates are available. - Show installation
and update progress, status, and errors. - Support application updates
from their GitHub repositories when a supported release or update method
is available. - Display the source repository and release information
where available. - Provide a service-specific configuration or
management entry where appropriate.

**Installed-state indicator:** - Show a green status dot when an
application is installed. - Do not show a green dot when it is not
installed. - The indicator must reflect the actual installation state,
not merely whether the application is listed.

GitHub update integration must validate the source and release
information before applying updates. Updates should preserve user
configuration and data whenever the upstream application supports that
behavior.

### 5.7 AI Gateway

Regen4 will provide an environment for AI-related services and
integrations.

-   AI Gateway is part of the product direction.
-   A built-in AI environment inspired by OpenCode is marked **Coming
    Soon**.
-   The initial interface may show the feature as Coming Soon.
-   Do not present unfinished AI functionality as available or
    operational.
-   The eventual implementation should provide a clear place to
    configure and manage supported AI services.

### 5.8 System Monitoring

Provide system monitoring for: - CPU usage. - RAM usage. - Device
temperature, when accessible. - Battery level and charging state, when
accessible. - Storage usage.

Dashboard requirements: - Present CPU, memory, and storage as circular
usage charts. - Show both used and total values where available. - Show
readable percentages. - Include a system-monitor area with CPU and RAM
usage history. - Refresh monitoring values periodically without making
the interface unnecessarily heavy. - Show an unavailable state when
Android or the device does not expose a metric. - Avoid reporting
fabricated or stale values as live metrics.

### 5.9 Authentication and Account Security

Regen4 must provide access protection for its management interface.

Required capabilities: - Login access. - Change username. - Change
password. - Securely store password credentials using an appropriate
password-hashing method; never store plaintext passwords. - Provide a
logout action. - Protect management functions and sensitive
configuration from unauthenticated access. - Provide a safe
password-change flow that verifies the current credential or uses an
equivalent secure recovery process. - Avoid exposing credentials in
logs, terminal output, URLs, or configuration screens.

Additional important security controls: - Bind services to the intended
network interfaces. - Make remote exposure explicit and configurable. -
Protect sensitive configuration and tokens. - Validate file operations
and paths to prevent access outside permitted directories. - Require
confirmation for destructive actions. - Provide clear status for
authentication and remote-access configuration.

## 6. Management Dashboard UI

The dashboard is the main overview page of the Regen4 management
interface.

### 6.1 Dashboard Layout

``` text
┌──────────────────────────────────────────────────────────────────────┐
│  [logo] REGEN4 SPACE                                    ● ONLINE     │
├───────────────┬──────────────────────────────────────────────────────┤
│               │                                                      │
│  WORKSPACE    │  Overview                         Wednesday, Dec 02  │
│               │  Welcome to Regen4 Space                             │
│  ◉ Dashboard  │                                                      │
│  ▣ Apps       │  ┌────────────┐ ┌────────────┐ ┌────────────┐        │
│  ◈ Services   │  │ CPU        │ │ MEMORY     │ │ STORAGE    │        │
│  ▤ File       │  │ (round     │ │ (round     │ │ (round     │        │
│  ⌘ Terminal   │  │  chart)    │ │  chart)    │ │  chart)    │        │
│  ⇄ Network    │  │  24%       │ │  3.2/6 GB  │ │  42/128 GB │        │
│               │  │  Normal    │ │  53%       │ │  33%       │        │
│  MANAGEMENT   │  └────────────┘ └────────────┘ └────────────┘        │
│               │                                                      │
│  ⚙ Settings   │  ┌──────────────────────────────────────────────┐    │
│  ◷ Logs       │  │ SYSTEM MONITOR                               │    │
│  ⓘ About      │  │                                              │    │
│               │  │  CPU Usage                                   │    │
│               │  │  ▂▃▂▄▅▃▂▅▆▃▂▃▅▂▃▂▅▃▂▃                       │    │
│               │  │                                              │    │
│               │  │  RAM Usage                                   │    │
│               │  │  ▃▃▄▃▅▅▄▃▅▆▅▄▃▅▃▂▃▅                         │    │
│               │  └──────────────────────────────────────────────┘    │
│               │                                                      │
│               │  RUNNING SERVICES                  VIEW ALL →        │
│               │  ┌────────────────────┐ ┌────────────────────┐       │
│               │  │ ● SSH Server       │ │ ● Web Server       │       │
│               │  │   Port: 22         │ │   Port: 8080       │       │
│               │  │   Running          │ │   Running          │       │
│               │  └────────────────────┘ └────────────────────┘       │
│               │                                                      │
│               │                                                      │
├───────────────┴──────────────────────────────────────────────────────┤
│  Regen4 Space v1.0.0                         Android Server Platform │
└──────────────────────────────────────────────────────────────────────┘
```

### 6.2 Dashboard Behavior

-   The header displays the Regen4 logo/name and overall server status.
-   The sidebar provides navigation to Dashboard, Apps, Services, File,
    Terminal, Network, Settings, Logs, and About.
-   CPU, memory, and storage cards display live values when available.
-   The system-monitor section displays CPU and RAM usage history.
-   Running Services displays active services, their ports, and current
    status.
-   The dashboard must distinguish online, offline, starting, and error
    states.
-   The date and displayed system information must come from the device
    or application runtime, not hardcoded sample values.

## 7. Apps Page

``` text
┌──────────────────────────────────────────────────────┐
│ Apps                                     [+ Install] │
│                                                      │
│ Search applications...                               │
│                                                      │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐   │
│ │ ● Node.js    │ │ ● Python     │ │ PHP          │   │
│ └──────────────┘ └──────────────┘ └──────────────┘   │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐   │
│ │ Nginx        │ │              │ │              │   │
│ └──────────────┘ └──────────────┘ └──────────────┘   │
│                                                      │
│ DISCOVER                                             │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐   │
│ │ Nextcloud    │ │ n8n          │ │ 9Router      │   │
│ └──────────────┘ └──────────────┘ └──────────────┘   │
└──────────────────────────────────────────────────────┘
```

-   Installed applications appear in the installed section.
-   A green dot appears only for applications that are actually
    installed.
-   Applications that are not installed do not display a green dot.
-   Discover lists applications available to install.
-   Selecting an application opens its details, available actions,
    status, and relevant configuration.
-   The Install button opens the supported installation flow.

## 8. Terminal Page

``` text
┌──────────────────────────────────────────────────────┐
│ Terminal                                 [+] [Clear] │
├──────────────────────────────────────────────────────┤
│                                                      │
│  regen4@android:~$                                   │
│  $ uname -a                                          │
│  Linux android 5.x aarch64                           │
│                                                      │
│  regen4@android:~$ _                                 │
│                                                      │
│                                                      │
├──────────────────────────────────────────────────────┤
│  Enter command...                              [Run] │
└──────────────────────────────────────────────────────┘
```

-   `+` creates a new terminal session.
-   `Clear` clears the visible terminal output.
-   The command input accepts commands supported by the configured
    Termux shell.
-   Output should preserve terminal formatting where supported.
-   The interface must clearly identify the active session.

## 9. File Manager Page

``` text
┌──────────────────────────────────────────────────────┐
│ File Manager                         [Upload] [New]  │
├──────────────────────────────────────────────────────┤
│  /storage/emulated/0                                 │
│                                                      │
│  📁 Android                                          │
│  📁 Regen4Space                                      │
│  📁 Documents                                        │
│  📁 Downloads                                        │
│  📁 Movies                                           │
│  📁 Music                                            │
└──────────────────────────────────────────────────────┘
```

-   The current directory path is visible at the top.
-   `Upload` allows users to upload files into the current directory.
-   `New` allows users to create a folder or file.
-   File and folder actions include copy, cut, paste, rename where
    supported, and delete with confirmation.
-   The displayed root and available directories depend on Termux and
    Android storage permissions.

## 10. Services Page

The Services page provides a central view of server processes and
installed services.

Requirements: - List available and installed services. - Show service
name, status, port, and access address when available. - Provide start,
stop, and restart actions where supported. - Provide access to
service-specific logs and configuration. - Clearly distinguish running,
stopped, starting, and failed states. - Include a service detail view
for supported services.

## 11. Network Page

The Network page provides information and controls for network access.

Requirements: - Show local network address information when available. -
Show the selected access mode: Local or Cloudflare Tunnel. - Show tunnel
connection status and hostname when configured. - Display service ports
and whether each service is reachable through the configured access
mode. - Provide clear controls for starting or stopping supported
remote-access components. - Explain connection failures with useful
status messages.

## 12. Logs Page

The Logs page displays server and service output in a simple
terminal-like layout.

Requirements: - Show timestamp, source/service, and message when
available. - Support selecting a log source. - Support clearing the
visible view. - Preserve stored log files when only the display is
cleared. - Make warnings and errors easy to distinguish. - Handle large
log streams without freezing the management interface.

## 13. Settings Page

Settings must include the essential platform configuration.

### Account

-   Login access.
-   Change username.
-   Change password.
-   Logout.

### Appearance

-   Choose the interface language: English or Indonesian.
-   Customize the theme color.
-   Customize the panel background.
-   Adjust the panel blur effect.
-   Provide a preview of appearance changes before applying them where
    practical.

### Server

-   Configure server preferences.
-   Configure startup behavior where supported.
-   Manage access mode preferences.
-   View relevant environment and storage paths.

### Security

-   Manage authentication settings.
-   Review remote-access exposure.
-   Protect sensitive tokens and configuration.
-   Provide safe defaults for network binding and access.

## 14. About Page

The About page displays: - Product name: Regen4 Space. - Version:
1.0.0. - Description: Android Server Platform. - Project information and
repository link when configured. - Installed component versions where
available. - License and credits when defined by the project.

## 15. UI/UX Requirements

The interface must follow these design principles:

-   **Simple:** Keep screens focused and avoid unnecessary visual
    elements.
-   **Professional:** Use consistent spacing, alignment, and component
    behavior.
-   **Modern:** Use a contemporary dashboard layout with clear
    hierarchy.
-   **Minimal outlines:** Avoid outlines and heavy borders. The delete
    action is the exception and may use a distinct outline or warning
    treatment.
-   **Readable typography:** Use a clear font at a comfortable size.
    Avoid text that is too small.
-   **Two languages:** Support English and Indonesian throughout the
    interface.
-   **Customizable appearance:** Let users customize the theme color,
    panel background, and blur effect.
-   **Consistent status indicators:** Use status colors consistently and
    do not rely on color alone to communicate meaning.
-   **Responsive layout:** The dashboard should remain usable on desktop
    and mobile browsers.
-   **User-friendly controls:** Actions must have clear labels,
    feedback, and confirmation for destructive operations.
-   **Performance-conscious:** Avoid unnecessary animations, heavy
    visual effects, and excessive resource usage.

### 15.1 Visual Direction

Suggested starting palette (all values may be customized by the user):

  Element            Default
  ------------------ ------------------------
  Main background    `#09090B`
  Panel background   `#18181B`
  Accent             `#A3E635`
  Main text          `#FAFAFA`
  Secondary text     `#A1A1AA`
  Success            Green status indicator
  Error              Red status indicator

Use a clean sans-serif font such as Inter or a comparable readable font.
Use rounded panels and restrained spacing. Avoid mixing many accent
colors.

### 15.2 Localization

-   English and Indonesian must be available.
-   The user can switch languages in Settings.
-   Navigation labels, buttons, status messages, dialogs, and error
    messages must use the selected language.
-   Avoid untranslated interface strings except for proper names,
    commands, paths, and technical identifiers.

## 16. Directory Structure

The Regen4 project files must be stored at:

``` text
/root/data/data/com.termux/home/Regen4Space
```

The runtime environment is:

``` text
/root/data/data/com.termux
```

A proposed project structure:

``` text
Regen4Space/
├── install.sh
├── Regen4
├── config/
│   ├── settings
│   └── services
├── core/
│   ├── startup
│   ├── runtime
│   ├── network
│   └── monitoring
├── modules/
│   ├── apps
│   ├── terminal
│   ├── file-manager
│   ├── logs
│   ├── services
│   ├── remote-access
│   └── ai-gateway
├── data/
│   ├── logs
│   ├── cache
│   └── state
└── README.md
```

This structure is a suggested organization, not a requirement to use
these exact filenames. Keep the implementation understandable and avoid
unnecessary layers or documentation files.

## 17. Reliability and Error Handling

-   Startup must report missing dependencies and configuration problems
    clearly.
-   A failed service must not be displayed as running.
-   Installation and update operations must report success or failure.
-   File operations must report permission and storage errors.
-   Network and tunnel failures must show useful diagnostics.
-   Monitoring must distinguish unavailable metrics from zero values.
-   Logs must make it possible to identify which service produced an
    error.
-   The management interface should remain usable when an individual
    service fails.
-   Do not silently discard user data or configuration during updates.

## 18. Security and Privacy

-   Authentication must protect the management interface.
-   Passwords must never be stored in plaintext.
-   Sensitive tokens and credentials must not be printed in logs.
-   Remote access must be opt-in and clearly visible.
-   Do not expose all local services automatically through a tunnel.
-   Validate file paths and restrict operations to permitted storage
    locations.
-   Confirm destructive actions.
-   Use trusted repository sources for application installation and
    updates.
-   Explain the permissions required by Termux and Android.
-   Provide safe defaults and clear warnings for risky network exposure.

## 19. Acceptance Criteria

Regen4 Space 1.0.0 is considered aligned with this PRD when:

1.  The project can be installed in Termux using the documented Git
    clone and `install.sh` flow.
2.  The `Regen4` command starts the platform.
3.  The startup menu offers Local and Cloudflare Tunnel modes.
4.  Supported runtimes such as Node.js, Python, and PHP can be managed.
5.  Supported services can be accessed through the configured local or
    remote network path.
6.  The built-in terminal accepts commands and displays their output.
7.  The file manager supports browsing, copy, cut, paste, folder
    creation, file creation, and confirmed deletion.
8.  The logs view displays server and service output.
9.  App Center distinguishes installed applications from discoverable
    applications and supports supported installation and GitHub update
    workflows.
10. The AI Gateway is clearly marked Coming Soon until its functionality
    is implemented.
11. Monitoring displays available CPU, RAM, temperature, battery, and
    storage information without fabricating unavailable values.
12. Login, username changes, and password changes are protected
    appropriately.
13. The interface supports English and Indonesian.
14. Users can customize theme color, panel background, and blur effect.
15. The interface follows the specified minimal, readable, professional
    design.
16. The application reports errors clearly and does not misrepresent
    stopped or failed services as online.

------------------------------------------------------------------------

**Product:** Regen4 Space\
**Version:** 1.0.0\
**Category:** Android Server Platform\
**Installation Environment:** Termux\
**Primary Command:** `Regen4`

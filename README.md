# WhatsApp Bulk Automation System - Client Setup Guide 🚀

Congratulations on receiving your high-volume WhatsApp automation hub. This local-first system is built for stability, speed, and real-time campaign tracking.

---

## 🛠️ Step 1: Preliminary Setup (First-time Only)
Before starting the system for the very first time, make sure you have **Node.js** installed on your Windows machine.

1.  **Install Node.js**: Download and install from [nodejs.org](https://nodejs.org/).
2.  **Install Dependencies**:
    *   Open a command prompt (CMD) in this project folder.
    *   Type: `cd server; npm install; cd ../client; npm install; cd ..`
    *   This will prepare the system.

---

## ⚡ Step 2: How to START the System (Daily Use)
You don't need to use the command line every day. We've included a **One-Click Startup Script**.

1.  **Double-click `START_SYSTEM.bat`** in the main folder.
2.  This will automatically:
    *   Clear any old zombie processes.
    *   Start the Backend (Port 5000).
    *   Start the Frontend Dashboard (Port 3000).
3.  Wait about 10 seconds, then open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 📱 Step 3: Linking your WhatsApp
1.  Once the dashboard opens, wait for the **QR Code** to generate.
2.  Open WhatsApp on your phone → **Linked Devices** → **Link a Device**.
3.  Scan the QR code on your computer screen.
4.  Once it says **"Connected"**, you are ready to send.

---

## 📈 Step 4: Running a Campaign
1.  **Upload Contacts**: Click the "Select CSV File" button. Make sure your file has `name` and `number` columns.
    *   _Tip: You can use the "Sample" button to download a template._
2.  **Write Message**: Compose your message. Use `{name}` to greet each customer personally.
3.  **Attach Image**: (Optional) Upload an image to send along with your message.
4.  **Limits & Pattern**: Choose your daily limit (e.g., 300 or 1,000) and adjust time-slot quotas if needed.
5.  **START**: Click the **START BULK AUTOMATION** button.

---

## 🔧 Pro Tips & Troubleshooting
*   **PAUSE & RESET**: Use the **PAUSE** button to stop anytime. If you want to start from the first contact again, click **RESET**.
*   **Failed Numbers**: If a number doesn't have WhatsApp, the system skips it automatically. You can download these via the **"Download Failed Numbers"** button to clean your database.
*   **Connection Lost**: If your internet drops or you close the app, simply run `START_SYSTEM.bat` again. Your progress is saved!

---
_Built for performance. Managed locally._

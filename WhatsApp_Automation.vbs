Set shell = CreateObject("WScript.Shell")
' Launch the WhatsApp_Automation_App.exe hidden (0)
shell.Run "cmd /c WhatsApp_Automation_App.exe", 0, False
' Wait a moment for server to start
WScript.Sleep 5000
' Open the dashboard in browser
shell.Run "http://localhost:5000"

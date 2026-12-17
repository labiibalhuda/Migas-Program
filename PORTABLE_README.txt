Migas Portable — local environment
=======================================

HOW IT WORKS
- Extract this folder anywhere, e.g.
    D:\ML\AI AGENT EDITABLE\migas-portable
- For first-time setup, double-click Install_Or_Update.bat while online.
  It creates .venv\ inside this folder and installs packages there.
- Start_Migas.bat uses this folder's .venv and can start offline after setup.

RUN
1. Double-click  Start_Migas.bat
2. Browser opens http://127.0.0.1:5055/
3. Keep API base URL empty in Settings for local mode.
4. Data saved in  migas_data\  next to this folder

MAINTENANCE
- Install_Or_Update.bat  — first-time setup or repair/update packages
- build_exe.bat          — build dist\MigasPortable.exe (uses same .venv)

DATA FOLDER
- Default:  <this_folder>\migas_data\
- Change in Settings → Local data folder

NOTE
- automl-alex may need Python 3.10 or 3.11
- If AutoML install fails, charts + save/load still work
- AI providers that use a remote API need connectivity; Demo runs locally.

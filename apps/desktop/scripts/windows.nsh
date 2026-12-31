# Assisted installers normally use the product name for the install folder.
# Keep the previous per-user path, including for silent installs and updates.
!define /redef APP_FILENAME "${APP_PACKAGE_NAME}"
!define /ifndef APP_PRODUCT_FILENAME "${PRODUCT_FILENAME}"

!ifndef BUILD_UNINSTALLER
  # The build stages the font and license beside the wizard artwork.
  !searchreplace GT_SETUP_FONT "${MUI_WELCOMEFINISHPAGE_BITMAP}" "sidebar.bmp" "KatagamiText.ttf"
  !searchreplace GT_SETUP_LICENSE "${MUI_WELCOMEFINISHPAGE_BITMAP}" "sidebar.bmp" "Katagami-OFL.txt"
  SetFont "Katagami Text" 9

  # Load before NSIS creates the dialog. FR_PRIVATE (0x10) keeps Katagami
  # local to this wizard, including the native controls and finish page.
  !macro customInit
    ${IfNot} ${Silent}
      InitPluginsDir
      File "/oname=$PLUGINSDIR\KatagamiText.ttf" "${GT_SETUP_FONT}"
      File "/oname=$PLUGINSDIR\Katagami-OFL.txt" "${GT_SETUP_LICENSE}"
      System::Call 'gdi32::AddFontResourceExW(w "$PLUGINSDIR\KatagamiText.ttf", i 0x10, p 0)'
    ${EndIf}
  !macroend

  Function .onGUIEnd
    System::Call 'gdi32::RemoveFontResourceExW(w "$PLUGINSDIR\KatagamiText.ttf", i 0x10, p 0)'
  FunctionEnd
!endif

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  Function showInstallButton
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
  FunctionEnd

  !insertmacro skipPageIfUpdated
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW showInstallButton
  !define MUI_WELCOMEPAGE_TITLE "Install ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT "Write offline and get suggestions as you type.$\r$\n$\r$\nSetup will install ${PRODUCT_NAME} for your Windows account and add shortcuts to the Start menu and desktop."
  !insertmacro MUI_PAGE_WELCOME
!macroend

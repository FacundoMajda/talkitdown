use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PasteMode {
    Auto,
    ClipboardOnly,
}

pub fn parse_paste_mode(value: &str) -> PasteMode {
    if value == "clipboard_only" {
        PasteMode::ClipboardOnly
    } else {
        PasteMode::Auto
    }
}

#[derive(Debug, Error)]
pub enum InjectionError {
    #[error("clipboard unavailable")]
    Unavailable,
    #[error("clipboard failure: {0}")]
    Windows(String),
}

#[cfg(windows)]
pub fn inject_text(text: &str, mode: PasteMode) -> Result<(), InjectionError> {
    set_clipboard_text(text)?;
    if mode == PasteMode::Auto {
        send_ctrl_v()?;
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn inject_text(_text: &str, _mode: PasteMode) -> Result<(), InjectionError> {
    Err(InjectionError::Unavailable)
}

#[cfg(windows)]
fn set_clipboard_text(text: &str) -> Result<(), InjectionError> {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData};
    use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
    use windows::Win32::System::Ole::CF_UNICODETEXT;
    use windows::Win32::Foundation::HWND;

    unsafe {
        OpenClipboard(Some(HWND::default())).map_err(|_| InjectionError::Unavailable)?;
        let _guard = ClipboardGuard;
        EmptyClipboard().map_err(|e| InjectionError::Windows(e.to_string()))?;
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let byte_len = wide.len() * 2;
        let handle = GlobalAlloc(GMEM_MOVEABLE, byte_len)
            .map_err(|e| InjectionError::Windows(e.to_string()))?;
        let locked = GlobalLock(handle);
        if locked.is_null() {
            let _ = GlobalUnlock(handle);
            return Err(InjectionError::Windows("lock failed".to_owned()));
        }
        std::ptr::copy_nonoverlapping(wide.as_ptr(), locked as *mut u16, wide.len());
        let _ = GlobalUnlock(handle);
        SetClipboardData(CF_UNICODETEXT.0 as u32, Some(HANDLE(handle.0)))
            .map_err(|e| InjectionError::Windows(e.to_string()))?;
        Ok(())
    }
}

#[cfg(windows)]
struct ClipboardGuard;

#[cfg(windows)]
impl Drop for ClipboardGuard {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::System::DataExchange::CloseClipboard();
        }
    }
}

#[cfg(windows)]
fn send_ctrl_v() -> Result<(), InjectionError> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY,
        VK_CONTROL, VK_V,
    };
    unsafe {
        let make_key = |vk: VIRTUAL_KEY, flags: u32| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: KEYBD_EVENT_FLAGS(flags),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let inputs = [
            make_key(VK_CONTROL, 0),
            make_key(VK_V, 0),
            make_key(VK_V, KEYEVENTF_KEYUP.0),
            make_key(VK_CONTROL, KEYEVENTF_KEYUP.0),
        ];
        let sent = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        if sent as usize != inputs.len() {
            return Err(InjectionError::Windows("sendinput partial".to_owned()));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paste_mode_parsing_matches_the_setting_values() {
        assert_eq!(parse_paste_mode("clipboard_only"), PasteMode::ClipboardOnly);
        assert_eq!(parse_paste_mode("auto"), PasteMode::Auto);
        assert_eq!(parse_paste_mode("garbage"), PasteMode::Auto);
    }

    #[test]
    #[cfg(windows)]
    #[ignore = "writes the real clipboard"]
    fn clipboard_receives_the_text() {
        inject_text("tid clipboard probe", PasteMode::ClipboardOnly).expect("clipboard must work");
    }
}

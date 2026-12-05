//! What lets this device sync (account key, tokens), kept encrypted on disk.

use super::*;

/// What lets this device sync. Never stored in the database.
pub struct Secrets {
    pub refresh_token: String,
    pub account_key: AccountKey,
}

#[derive(Serialize, Deserialize)]
pub(super) struct StoredSecrets {
    pub(super) refresh_token: String,
    pub(super) account_key: String,
}

/// Device secrets on disk, encrypted for the signed-in Windows user (DPAPI).
pub(super) mod vault {
    use super::*;
    use base64::Engine;
    const FILE: &str = "sync-secrets.bin";
    fn b64() -> base64::engine::GeneralPurpose {
        base64::engine::general_purpose::STANDARD
    }

    pub fn save(dir: &Path, s: &Secrets) -> std::io::Result<()> {
        let plain = serde_json::to_vec(&StoredSecrets {
            refresh_token: s.refresh_token.clone(),
            account_key: b64().encode(s.account_key.bytes()),
        })?;
        std::fs::write(dir.join(FILE), protect(&plain)?)
    }

    pub fn load(dir: &Path) -> Option<Secrets> {
        let data = std::fs::read(dir.join(FILE)).ok()?;
        let plain = unprotect(&data).ok()?;
        let s: StoredSecrets = serde_json::from_slice(&plain).ok()?;
        let key: [u8; 32] = b64().decode(s.account_key).ok()?.try_into().ok()?;
        Some(Secrets {
            refresh_token: s.refresh_token,
            account_key: AccountKey::from_bytes(key),
        })
    }

    pub fn clear(dir: &Path) {
        let _ = std::fs::remove_file(dir.join(FILE));
    }

    #[cfg(windows)]
    fn dpapi(data: &[u8], encrypt: bool) -> std::io::Result<Vec<u8>> {
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        };
        let input = CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        };
        let mut out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: std::ptr::null_mut(),
        };
        let ok = unsafe {
            if encrypt {
                CryptProtectData(
                    &input,
                    std::ptr::null(),
                    std::ptr::null(),
                    std::ptr::null(),
                    std::ptr::null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut out,
                )
            } else {
                CryptUnprotectData(
                    &input,
                    std::ptr::null_mut(),
                    std::ptr::null(),
                    std::ptr::null(),
                    std::ptr::null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut out,
                )
            }
        };
        if ok == 0 || out.pbData.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        let bytes = unsafe { std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec() };
        unsafe {
            LocalFree(out.pbData as _);
        }
        Ok(bytes)
    }

    #[cfg(windows)]
    fn protect(d: &[u8]) -> std::io::Result<Vec<u8>> {
        dpapi(d, true)
    }
    #[cfg(windows)]
    fn unprotect(d: &[u8]) -> std::io::Result<Vec<u8>> {
        dpapi(d, false)
    }
    // Other platforms use their own key stores (Keystore/Keychain) in their apps.
    #[cfg(not(windows))]
    fn protect(d: &[u8]) -> std::io::Result<Vec<u8>> {
        Ok(d.to_vec())
    }
    #[cfg(not(windows))]
    fn unprotect(d: &[u8]) -> std::io::Result<Vec<u8>> {
        Ok(d.to_vec())
    }
}

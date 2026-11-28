use std::path::PathBuf;

use crate::{SessionStore, StorageError, TranscriptLine};

pub struct SessionExportData<'a> {
    pub row: &'a crate::SessionRow,
    pub lines: &'a [TranscriptLine],
}

fn format_timestamp(start: Option<f64>) -> String {
    let Some(start) = start else {
        return String::new();
    };
    let secs = start as i64;
    format!("{:02}:{:02}:{:02}", secs / 3600, (secs % 3600) / 60, secs % 60)
}

fn format_duration(sec: f64) -> String {
    let total = sec as i64;
    let hours = total / 3600;
    let minutes = (total % 3600) / 60;
    let seconds = total % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{seconds:02}")
    } else {
        format!("{minutes}:{seconds:02}")
    }
}

fn iso_from_unix(unix: f64) -> String {
    let total_secs = unix as i64;
    let days = total_secs / 86_400;
    let day_secs = total_secs % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}",
        day_secs / 3600,
        (day_secs % 3600) / 60,
        day_secs % 60
    )
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (if month <= 2 { year + 1 } else { year }, month, day)
}

fn norm_words(text: &str) -> Vec<String> {
    text.split_whitespace()
        .map(|word| {
            word.to_lowercase()
                .chars()
                .filter(|c| c.is_alphanumeric())
                .collect()
        })
        .filter(|word: &String| !word.is_empty())
        .collect()
}

fn dedupe_overlap(lines: &[TranscriptLine]) -> Vec<&TranscriptLine> {
    let mut result: Vec<&TranscriptLine> = Vec::new();
    let mut previous: Vec<String> = Vec::new();
    for line in lines {
        let current_words = norm_words(&line.text);
        let mut cut = 0usize;
        let max_match = previous.len().min(current_words.len()).min(20);
        for size in (3..=max_match).rev() {
            if previous[previous.len() - size..] == current_words[..size] {
                cut = size;
                break;
            }
        }
        let total_words = line.text.split_whitespace().count();
        if cut > 0 {
            let kept_count = current_words.len() - cut;
            let kept: Vec<&str> = line.text.split_whitespace().skip(total_words - kept_count).collect();
            if kept.is_empty() {
                previous = current_words;
                continue;
            }
        }
        result.push(line);
        previous = current_words;
    }
    result
}

fn yaml_escape(value: &str) -> String {
    if value.is_empty() {
        return "''".to_owned();
    }
    value.to_owned()
}

fn yaml_frontmatter(
    started_iso: &str,
    ended_iso: &str,
    duration_sec: f64,
    word_count: i64,
    line_count: usize,
    model: &str,
) -> String {
    let words_per_minute = if duration_sec > 0.0 {
        (word_count as f64 / (duration_sec / 60.0) * 10.0).round() / 10.0
    } else {
        0.0
    };
    let mut entries: Vec<(String, String)> = Vec::new();
    if !started_iso.is_empty() {
        entries.push(("started_at".to_owned(), yaml_escape(started_iso)));
    }
    if !ended_iso.is_empty() {
        entries.push(("ended_at".to_owned(), yaml_escape(ended_iso)));
    }
    if duration_sec != 0.0 {
        entries.push(("duration_sec".to_owned(), format!("{duration_sec:.1}")));
    }
    if word_count != 0 {
        entries.push(("word_count".to_owned(), word_count.to_string()));
    }
    if line_count != 0 {
        entries.push(("line_count".to_owned(), line_count.to_string()));
    }
    if words_per_minute != 0.0 {
        entries.push(("words_per_minute".to_owned(), format!("{words_per_minute:.1}")));
    }
    if !model.is_empty() {
        entries.push(("model".to_owned(), yaml_escape(model)));
    }
    let mut out = String::from("---\n");
    for (key, value) in entries {
        out.push_str(&format!("{key}: {value}\n"));
    }
    out.push_str("---\n");
    out
}

fn transcript_section(lines: &[TranscriptLine], duration_sec: f64, word_count: i64) -> String {
    if lines.is_empty() {
        return String::new();
    }
    let entries = dedupe_overlap(lines);
    let sources_present: std::collections::BTreeSet<&str> = lines
        .iter()
        .filter_map(|line| line.source.as_deref())
        .collect();
    let mark_source = sources_present.len() > 1;
    let header = "## Transcript\n";
    let summary = format!(
        "_{} \u{b7} {} words \u{b7} {} segments_\n\n",
        format_duration(duration_sec),
        word_count,
        entries.len()
    );
    let mut bullets: Vec<String> = Vec::new();
    let mut last_ts: Option<f64> = None;
    for entry in entries {
        let ts = entry.start_sec;
        let trimmed = entry.text.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut show_ts = false;
        if let Some(ts) = ts {
            if last_ts.is_none() || ts - last_ts.unwrap() >= 5.0 {
                show_ts = true;
            } else if bullets.last().map(|b: &String| !b.starts_with("- [")).unwrap_or(false) {
                show_ts = true;
            }
            if ts - last_ts.unwrap_or(0.0) >= 30.0 {
                show_ts = true;
            }
        }
        let prefix = if show_ts {
            format!("[{}] ", format_timestamp(ts))
        } else {
            String::new()
        };
        let source_tag = if mark_source && entry.source.as_deref() == Some("microphone") {
            "**[You]** "
        } else {
            ""
        };
        bullets.push(format!("- {prefix}{source_tag}{trimmed}"));
        last_ts = ts;
    }
    header.to_owned() + &summary + &bullets.join("\n") + "\n"
}

pub fn build_content(row: &crate::SessionRow, lines: &[TranscriptLine]) -> String {
    let started_iso = iso_from_unix(row.started_at);
    let ended_iso = row.ended_at.map(iso_from_unix).unwrap_or_default();
    yaml_frontmatter(
        &started_iso,
        &ended_iso,
        row.duration_sec,
        row.word_count,
        lines.len(),
        row.model.as_deref().unwrap_or(""),
    ) + &transcript_section(lines, row.duration_sec, row.word_count)
        + &match &row.notes {
            Some(notes) if !notes.is_empty() => format!("\n## Notes\n\n{notes}\n"),
            _ => String::new(),
        }
        + &match &row.enhanced {
            Some(enhanced) if !enhanced.is_empty() => format!("\n## Enhanced Transcript\n\n{enhanced}\n"),
            _ => String::new(),
        }
        + "\n"
}

impl SessionStore {
    pub fn export_session_markdown(&self, session_id: &str) -> Result<String, StorageError> {
        let row = self
            .get_session(session_id)?
            .ok_or_else(|| StorageError::Export(format!("No such session: {session_id:?}")))?;
        let lines = self.get_transcript(session_id)?;
        let content = build_content(&row, &lines);
        let path = self.sessions_dir().join(format!("{session_id}.md"));
        std::fs::write(&path, &content)?;
        self.update_session_meta(session_id, None, Some(&path.to_string_lossy()), None)?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn export_session_srt(&self, session_id: &str) -> Result<String, StorageError> {
        let row = self
            .get_session(session_id)?
            .ok_or_else(|| StorageError::Export(format!("No such session: {session_id:?}")))?;
        let lines = self.get_transcript(session_id)?;
        let content = super::srt::generate_srt(&lines)?;
        let title = row.title.as_deref().unwrap_or("").trim().to_owned();
        let base = if title.is_empty() {
            super::srt::sanitize_filename(session_id)
        } else {
            super::srt::sanitize_filename(&title)
        };
        let path = self.sessions_dir().join(format!("{base}.srt"));
        std::fs::write(&path, &content)?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn sessions_dir(&self) -> PathBuf {
        self.db_path
            .parent()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{SessionStore, TranscriptLine};
    use std::path::Path;

    fn temp_store(tag: &str) -> (SessionStore, PathBuf) {
        let dir = std::env::temp_dir().join(format!("tid-export-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = SessionStore::open(&dir.join("index.db")).expect("store must open");
        (store, dir)
    }

    fn sample_lines() -> Vec<TranscriptLine> {
        vec![
            TranscriptLine {
                id: 1,
                start_sec: Some(0.0),
                end_sec: Some(4.0),
                text: "hola a todos".to_owned(),
                line_type: "final".to_owned(),
                source: Some("system".to_owned()),
            },
            TranscriptLine {
                id: 2,
                start_sec: Some(4.0),
                end_sec: Some(8.0),
                text: "yo tambien opino".to_owned(),
                line_type: "final".to_owned(),
                source: Some("microphone".to_owned()),
            },
        ]
    }

    #[test]
    fn markdown_export_writes_file_and_persists_md_path() {
        let (store, dir) = temp_store("md");
        store.create_session("s-1", 1_700_000_000.0, Some("parakeet"), None).unwrap();
        for line in sample_lines() {
            let transcript_line = line;
            let _id = store
                .append_line(
                    "s-1",
                    transcript_line.start_sec,
                    transcript_line.end_sec,
                    &transcript_line.text,
                    "final",
                    transcript_line.source.as_deref(),
                )
                .unwrap();
            drop(transcript_line);
        }
        store.end_session("s-1", 1_700_000_010.0, 10.0, 5).unwrap();

        let path = store.export_session_markdown("s-1").expect("export");
        let path = Path::new(&path);
        assert!(path.is_file());
        assert!(path.to_string_lossy().contains("s-1.md"));
        let content = std::fs::read_to_string(path).unwrap();
        assert!(content.starts_with("---\n"));
        assert!(content.contains("started_at:"));
        assert!(content.contains("## Transcript"));
        assert!(content.contains("hola a todos"));
        assert!(content.contains("**[You]**"));
        let row = store.get_session("s-1").unwrap().unwrap();
        assert_eq!(row.md_path.as_deref(), Some(path.to_string_lossy().as_ref()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn srt_export_writes_sanitized_title_file_and_errors_on_missing_session() {
        let (store, dir) = temp_store("srt");
        store.create_session("s-2", 1.0, None, None).unwrap();
        store.update_session_meta("s-2", Some("mi: reunion?"), None, None).unwrap();
        store
            .append_line("s-2", Some(0.0), Some(2.0), "hola", "final", None)
            .unwrap();

        let path = store.export_session_srt("s-2").expect("export");
        assert!(Path::new(&path).is_file());
        assert!(path.contains("mi reunion.srt"));
        assert!(store.export_session_srt("missing").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn duration_format_compact_without_hours() {
        assert_eq!(format_duration(125.0), "2:05");
        assert_eq!(format_duration(3725.0), "1:02:05");
    }
}

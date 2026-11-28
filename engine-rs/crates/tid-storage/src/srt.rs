use crate::TranscriptLine;
use crate::StorageError;

pub const SRT_CHARS_PER_LINE: usize = 42;
pub const SRT_WORDS_PER_BLOCK: usize = 42;
pub const SRT_LINES_PER_BLOCK: usize = 2;
pub const SRT_DEFAULT_SEGMENT_DURATION: f64 = 1.0;

pub fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => ' ',
            c if (c as u32) < 0x20 => ' ',
            c => c,
        })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        "session".to_owned()
    } else {
        collapsed
    }
}

fn round_half_even(value: f64) -> i64 {
    let floor = value.floor();
    let diff = value - floor;
    if diff > 0.5 {
        (floor + 1.0) as i64
    } else if diff < 0.5 {
        floor as i64
    } else if (floor as i64) % 2 == 0 {
        floor as i64
    } else {
        (floor + 1.0) as i64
    }
}

pub fn srt_time(seconds: f64) -> String {
    let ms = round_half_even(seconds * 1000.0);
    let hours = ms / 3_600_000;
    let minutes = (ms % 3_600_000) / 60_000;
    let secs = (ms % 60_000) / 1000;
    let millis = ms % 1000;
    format!("{hours:02}:{minutes:02}:{secs:02},{millis:03}")
}

fn wrap_line(text: &str, max_chars: usize) -> Vec<String> {
    let words: Vec<&str> = text.split_whitespace().collect();
    if words.is_empty() {
        return Vec::new();
    }
    let mut lines = Vec::new();
    let mut current = words[0].to_owned();
    for word in &words[1..] {
        if current.chars().count() + 1 + word.chars().count() <= max_chars {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(std::mem::take(&mut current));
            current = word.to_string();
        }
    }
    lines.push(current);
    lines
}

fn block_word_count(block: &[String]) -> usize {
    block.iter().map(|line| line.split_whitespace().count()).sum()
}

fn group_into_blocks(lines: Vec<String>, max_words: usize, max_lines: usize) -> Vec<Vec<String>> {
    if lines.is_empty() {
        return Vec::new();
    }
    let mut blocks = Vec::new();
    let mut current: Vec<String> = Vec::new();
    let mut current_words = 0;
    for line in lines {
        let words_in_line = line.split_whitespace().count();
        if !current.is_empty()
            && (current.len() >= max_lines || current_words + words_in_line > max_words)
        {
            blocks.push(std::mem::take(&mut current));
            current_words = 0;
        }
        current_words += words_in_line;
        current.push(line);
    }
    if !current.is_empty() {
        blocks.push(current);
    }
    blocks
}

fn segment_to_blocks(text: &str) -> Vec<Vec<String>> {
    let lines = wrap_line(text, SRT_CHARS_PER_LINE);
    group_into_blocks(lines, SRT_WORDS_PER_BLOCK, SRT_LINES_PER_BLOCK)
}

pub fn generate_srt(lines: &[TranscriptLine]) -> Result<String, StorageError> {
    let usable: Vec<&TranscriptLine> = lines.iter().filter(|line| !line.text.trim().is_empty()).collect();
    if usable.is_empty() {
        return Err(StorageError::Export("No transcript text to export as SRT".to_owned()));
    }
    let timed: Vec<&TranscriptLine> = usable.iter().copied().filter(|line| line.start_sec.is_some()).collect();
    if timed.is_empty() {
        return Err(StorageError::Export("No timed transcript segments to export as SRT".to_owned()));
    }

    let mut out_parts: Vec<String> = Vec::new();
    let mut index = 0usize;
    for (position, line) in timed.iter().enumerate() {
        let start = line.start_sec.unwrap_or(0.0);
        let mut end = line.end_sec.unwrap_or(0.0);
        if end == 0.0 {
            end = timed
                .get(position + 1)
                .and_then(|next| next.start_sec)
                .unwrap_or(start + SRT_DEFAULT_SEGMENT_DURATION);
        }
        if end <= start {
            end = start + SRT_DEFAULT_SEGMENT_DURATION;
        }
        let blocks = segment_to_blocks(line.text.trim());
        if blocks.is_empty() {
            continue;
        }
        let total_words: usize = blocks.iter().map(|b| block_word_count(b)).sum();
        let total_words = total_words.max(1);
        let mut offset = 0.0f64;
        for block in &blocks {
            let share = block_word_count(block) as f64 / total_words as f64;
            let span = (end - start) * share;
            let block_start = start + offset;
            let block_end = block_start + span;
            offset += span;
            index += 1;
            out_parts.push(format!(
                "{}\n{} --> {}\n{}",
                index,
                srt_time(block_start),
                srt_time(block_end),
                block.join("\n")
            ));
        }
    }
    if out_parts.is_empty() {
        return Err(StorageError::Export("No timed transcript segments to export as SRT".to_owned()));
    }
    Ok(out_parts.join("\n\n") + "\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(start: Option<f64>, end: Option<f64>, text: &str) -> TranscriptLine {
        TranscriptLine {
            id: 0,
            start_sec: start,
            end_sec: end,
            text: text.to_owned(),
            line_type: "final".to_owned(),
            source: None,
        }
    }

    #[test]
    fn srt_time_formats_the_standard_clock() {
        assert_eq!(srt_time(0.0), "00:00:00,000");
        assert_eq!(srt_time(3661.5), "01:01:01,500");
        assert_eq!(srt_time(59.999), "00:00:59,999");
        assert_eq!(srt_time(0.0005), "00:00:00,000");
    }

    #[test]
    fn sanitize_filename_strips_hostile_characters_and_never_empties() {
        assert_eq!(sanitize_filename("meeting: notes?"), "meeting notes");
        assert_eq!(sanitize_filename("a/b\\c|d*e"), "a b c d e");
        assert_eq!(sanitize_filename("   "), "session");
        assert_eq!(sanitize_filename(""), "session");
    }

    #[test]
    fn wrap_line_never_breaks_words() {
        let lines = wrap_line("uno dos tres cuatro cinco", 9);
        assert_eq!(lines, vec!["uno dos", "tres", "cuatro", "cinco"]);
    }

    #[test]
    fn generate_srt_numbers_cues_and_splits_long_segments() {
        let long_text = "palabra ".repeat(30).trim_end().to_owned();
        let lines = vec![line(Some(0.0), Some(10.0), &long_text)];
        let srt = generate_srt(&lines).unwrap();
        assert!(srt.starts_with("1\n00:00:00,000 --> "));
        assert!(srt.contains("2\n"));
        assert!(srt.ends_with("\n\n"));
    }

    #[test]
    fn missing_end_uses_next_start_or_default_duration() {
        let lines = vec![
            line(Some(0.0), None, "primera linea"),
            line(Some(3.0), None, "segunda linea"),
        ];
        let srt = generate_srt(&lines).unwrap();
        assert!(srt.contains("00:00:00,000 --> 00:00:03,000"));
        assert!(srt.contains("00:00:03,000 --> 00:00:04,000"));
    }

    #[test]
    fn empty_and_untimed_transcripts_error() {
        assert!(generate_srt(&[]).is_err());
        let untimed = vec![line(None, None, "sin tiempos")];
        assert!(generate_srt(&untimed).is_err());
    }
}

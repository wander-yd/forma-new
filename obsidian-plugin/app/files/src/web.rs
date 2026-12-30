//! Asks a web page what it is called, for the words of a pasted address (src/linktitle.ts reads the title). The page of the
//! app reaches no network itself; this is the one thing that does. It only reads, sends nothing but the address, and
//! reaches public places only: a name that leads to this computer or to the network at home is not asked, also not when
//! another site sends us there.

use std::io::Read;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use ureq::config::Config;
use ureq::http::Uri;
use ureq::unversioned::resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{DefaultConnector, NextTimeout};
use ureq::{Agent, Error};
use url::Url;

/// All of one question takes no longer than this (the page waits as long: TIMEOUT in src/linktitle.ts).
const LONGEST: Duration = Duration::from_secs(10);
/// No more of a page is read (MAX_READ there).
const MOST: u64 = 1_000_000;

/// No more questions than this in a minute (two for each pasted address), and no longer address: something bad in the page
/// could else send the notes out in them, a piece at a time.
const QUESTIONS: usize = 30;
const LONGEST_ADDRESS: usize = 2000;
static ASKED: Mutex<Vec<Instant>> = Mutex::new(vec![]);

/// Is one more question at `now` within the limit? Counted when it is.
fn one_more(asked: &mut Vec<Instant>, now: Instant) -> bool {
    asked.retain(|t| now.duration_since(*t) < Duration::from_secs(60));
    let may = asked.len() < QUESTIONS;
    if may { asked.push(now); }
    may
}

/// How a site answered. `length`: the size it says the page has, 0 when it does not say.
#[derive(Debug, PartialEq, Eq)]
pub struct Page {
    pub status: u16,
    pub kind: String,
    pub length: u64,
    pub bytes: Vec<u8>,
}

/// Is `ip` on the internet, and not this computer or a network at home or at work?
fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, c, _] = v4.octets();
            // (198.18.x.x counts as public: programs that lead the traffic of a computer elsewhere give every site such a number.)
            !(v4.is_private() || v4.is_loopback() || v4.is_link_local() || v4.is_documentation() || a == 0 || a >= 224 || (a == 100 && (64..128).contains(&b)) || (a, b, c) == (192, 0, 0))
        }
        IpAddr::V6(v6) => {
            let s = v6.segments();
            let inside = |high: u16, low: u16| IpAddr::V4(Ipv4Addr::from((u32::from(high) << 16) | u32::from(low)));
            match s {
                [0, 0, 0, 0, 0, 0xffff, high, low] | [0x64, 0xff9b, 0, 0, 0, 0, high, low] | [0x2002, high, low, ..] => public(inside(high, low)),
                [0x2001, 0xdb8, ..] | [0x2001, 0, ..] => false,
                _ => s[0] & 0xe000 == 0x2000,
            }
        }
    }
}

/// Finds the numbers of a name, public ones only. Asked again for every site that another one sends us to.
#[derive(Debug)]
struct Public(fn(IpAddr) -> bool);

impl Resolver for Public {
    fn resolve(&self, uri: &Uri, config: &Config, timeout: NextTimeout) -> Result<ResolvedSocketAddrs, Error> {
        let found = DefaultResolver::default().resolve(uri, config, timeout)?;
        let mut to = self.empty();
        found.iter().filter(|a| (self.0)(a.ip())).for_each(|a| to.push(*a));
        if to.is_empty() { Err(Error::HostNotFound) } else { Ok(to) }
    }
}

/// Asks for the page at `url`; with `head` only what kind of thing it is and how large.
pub fn page(url: &str, head: bool) -> Result<Page, String> {
    let mut asked = ASKED.lock().unwrap_or_else(|e| e.into_inner());
    if url.len() > LONGEST_ADDRESS || !one_more(&mut asked, Instant::now()) {
        return Err("too much to ask".into());
    }
    drop(asked);
    ask(url, head, public)
}

fn ask(url: &str, head: bool, may: fn(IpAddr) -> bool) -> Result<Page, String> {
    let at = Url::parse(url).map_err(|e| e.to_string())?;
    if !matches!(at.scheme(), "http" | "https") || !at.username().is_empty() || at.password().is_some() {
        return Err("not the address of a web page".into());
    }
    let config = Config::builder()
        .timeout_global(Some(LONGEST))
        .http_status_as_error(false)
        .max_redirects(8)
        .proxy(None) // (its numbers would be looked at in place of the site's)
        .user_agent("Mozilla/5.0 (compatible; Forma)");
    #[cfg(windows)]
    let config = config.tls_config(ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).root_certs(ureq::tls::RootCerts::PlatformVerifier).build());
    let agent = Agent::with_parts(config.build(), DefaultConnector::default(), Public(may));
    let call = if head { agent.head(at.as_str()) } else { agent.get(at.as_str()) };
    let mut answer = call.header("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5").call().map_err(|e| e.to_string())?;
    let said = |name: &str| answer.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let (kind, length) = (said("content-type"), said("content-length").parse().unwrap_or(0));
    let mut bytes = vec![];
    if !head {
        answer.body_mut().as_reader().take(MOST).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    }
    Ok(Page { status: answer.status().as_u16(), kind, length, bytes })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    /// A site on this computer that gives these answers, one after the other, and tells what it was asked.
    fn site(answers: Vec<String>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let door = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}", door.local_addr().unwrap());
        let asked = std::thread::spawn(move || answers.into_iter().map(|answer| {
            let (mut to, _) = door.accept().unwrap();
            let lines: Vec<String> = BufReader::new(to.try_clone().unwrap()).lines().map_while(|l| l.ok().filter(|l| !l.is_empty())).collect();
            let _ = to.write_all(answer.as_bytes());
            lines.join("\n")
        }).collect());
        (at, asked)
    }
    fn answer(more: &str, body: &str) -> String {
        format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n{more}\r\n{body}", body.len())
    }

    #[test]
    fn only_public_numbers() {
        for ip in ["93.184.215.14", "8.8.8.8", "198.18.0.7", "2606:4700::1111", "::ffff:8.8.8.8"] { assert!(public(ip.parse().unwrap()), "{ip}"); }
        for ip in ["127.0.0.1", "10.0.0.1", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.100.1.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::", "ff02::1"] {
            assert!(!public(ip.parse().unwrap()), "{ip}");
        }
    }

    #[test]
    fn a_few_questions_a_minute() {
        let (mut asked, start) = (vec![], Instant::now());
        assert!((0..QUESTIONS).all(|i| one_more(&mut asked, start + Duration::from_secs(i as u64))));
        assert!(!one_more(&mut asked, start + Duration::from_secs(59)));
        assert!(one_more(&mut asked, start + Duration::from_secs(61)));
        assert!(page(&format!("https://example.com/{}", "x".repeat(LONGEST_ADDRESS)), true).is_err());
    }

    #[test]
    fn a_page_is_read() {
        let (at, asked) = site(vec![answer("", ""), "HTTP/1.1 302 Found\r\nLocation: /there\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into(), answer("", "<title>旅行</title>")]);
        let head = ask(&format!("{at}/a"), true, |_| true).unwrap();
        assert_eq!((head.status, head.kind.as_str(), head.bytes.len()), (200, "text/html; charset=utf-8", 0));
        let page = ask(&format!("{at}/a#part"), false, |_| true).unwrap();
        assert_eq!((page.length, String::from_utf8(page.bytes).unwrap()), (21, "<title>旅行</title>".to_string()));
        let asked = asked.join().unwrap();
        assert!(asked[0].starts_with("HEAD /a HTTP/1.1") && asked[1].starts_with("GET /a HTTP/1.1") && asked[2].starts_with("GET /there HTTP/1.1"), "{asked:?}");
        assert!(!asked.join("\n").to_lowercase().contains("cookie"));
    }

    #[test]
    fn no_more_than_the_start_of_a_large_page() {
        let (at, _asked) = site(vec![answer("", &"x".repeat(1_200_000))]);
        assert_eq!(ask(&at, false, |_| true).unwrap().bytes.len() as u64, MOST);
    }

    #[test]
    fn nothing_on_this_computer_and_no_other_kind_of_address() {
        let (at, _asked) = site(vec![answer("", "secret")]);
        let port = at.rsplit(':').next().unwrap().to_string();
        for url in [at.clone(), format!("http://localhost:{port}/"), format!("http://[::1]:{port}/"), "file:///etc/passwd".into(), "ftp://example.com/".into(), "http://me:pass@example.com/".into(), "no".into()] {
            assert!(page(&url, false).is_err(), "{url}");
        }
    }
}

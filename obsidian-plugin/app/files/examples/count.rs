//! For smoke/winapp-turns.mjs: another program that takes turns. Reads the number in a file and writes the next one, many
//! times, with a pause where another could come in between. `count <vault> <locks> <file> <times> [hold]`; with hold it
//! takes the turn, says so, and never gives it back.

use std::path::Path;
use std::thread::sleep;
use std::time::Duration;

use forma_files::turns::Turns;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (vault, file) = (Path::new(&a[1]), &a[3]);
    let turns = Turns::with_times(vault, Path::new(&a[2]), Duration::from_secs(1), Duration::from_secs(12));
    let at = vault.join(file);
    if a.get(5).is_some_and(|h| h == "hold") {
        turns.take(file).expect("the lock");
        println!("held");
        sleep(Duration::from_secs(60));
        return;
    }
    for _ in 0..a[4].parse::<u32>().unwrap() {
        let token = turns.take(file).expect("the lock");
        let n: u32 = std::fs::read_to_string(&at).unwrap().trim().parse().unwrap();
        sleep(Duration::from_millis(1));
        std::fs::write(&at, (n + 1).to_string()).unwrap();
        turns.leave(file, &token);
    }
}

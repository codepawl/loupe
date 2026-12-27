// The browser supplies [left, top, right, bottom] for each control.
// Never retain DOM data across calls. Return indices in document order.
use std::cell::RefCell;

#[derive(Default)]
struct Buffers {
    rects: Vec<[f64; 4]>,
    pairs: Vec<[u32; 2]>,
}

thread_local! {
    static BUFFERS: RefCell<Buffers> = RefCell::new(Buffers::default());
}

#[no_mangle]
pub extern "C" fn input(count: u32) -> *mut [f64; 4] {
    BUFFERS.with(|cell| {
        let mut data = cell.borrow_mut();
        data.rects.resize(count as usize, [0.0; 4]);
        data.rects.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn output() -> *const [u32; 2] {
    BUFFERS.with(|cell| cell.borrow().pairs.as_ptr())
}

#[no_mangle]
pub extern "C" fn sweep(spacing: bool) -> i32 {
    BUFFERS.with(|cell| {
        let mut data = cell.borrow_mut();
        let Buffers { rects, pairs } = &mut *data;
        pairs.clear();
        let mut order: Vec<usize> = (0..rects.len()).collect();
        order.sort_unstable_by(|&a, &b| rects[a][1].total_cmp(&rects[b][1]));
        for (pos, &a) in order.iter().enumerate() {
            let first = rects[a];
            for &b in &order[pos + 1..] {
                let other = rects[b];
                if spacing {
                    if other[1] - first[1] >= 24.0 {
                        break;
                    }
                    if (other[0] - first[0]).abs() >= 24.0 {
                        continue;
                    }
                } else {
                    if first[3] - other[1] <= 3.0 {
                        break;
                    }
                    if first[2].min(other[2]) - first[0].max(other[0]) <= 3.0 {
                        continue;
                    }
                }
                if pairs.len() >= 262144 {
                    return -1;
                }
                pairs.push([a.min(b) as u32, a.max(b) as u32]);
            }
        }
        pairs.sort_unstable();
        pairs.len() as i32
    })
}

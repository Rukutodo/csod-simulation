# Session Documentation: Container-Based Responsiveness Fix

**Date**: Saturday, 10 January 2026  
**Project**: External CSOD Dashboard (`awsTest.html`)  
**Objective**: Overcome iframe media query limitations for reliable mobile display.

---

## 1. Container-Based Responsiveness (ResizeObserver)

### Purpose
Standard CSS Media Queries (`@media`) often fail when a website is hosted inside an iframe (like a CSOD widget). This is because the `@media` rule looks at the **browser window** width, but the iframe may remain wide even if the parent page is small.

### Initial Implementation (Window-Based)
```css
/* Only triggers if the whole browser window is small */
@media (max-width: 768px) {
    .header { flex-direction: column; }
}
```

### Changed Implementation (Container-Based)
**JavaScript Observer**:
Detects the actual width of the widget's container and applies a `.mobile-mode` class to the body.
```javascript
const resizeObserver = new ResizeObserver(entries => {
    for (let entry of entries) {
        const width = entry.contentRect.width;
        if (width < 768) {
            document.body.classList.add("mobile-mode");
        } else {
            document.body.classList.remove("mobile-mode");
        }
    }
});
resizeObserver.observe(document.body);
```

**Updated CSS**:
All responsive styles now trigger on both window size AND the `.mobile-mode` class.
```css
@media (max-width: 768px), body.mobile-mode {
    .header { flex-direction: column; }
    /* ... other responsive rules ... */
}
```

### Explanation & Utility
*   **Reliability**: This fix ensures the dashboard switches to its mobile layout whenever it is placed in a narrow space, regardless of the browser's zoom level or window size.
*   **Testing**: This makes testing in "Device Mode" (Chrome DevTools) work perfectly because the iframe's internal width is correctly monitored.
*   **Stability**: Prevents the "squashed" look by proactively adapting to the available space.

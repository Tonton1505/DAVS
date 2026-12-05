import { describe, expect, it } from "vitest";
import { applyDomLocale, translateTextToEn, translateTextToVi } from "../dom-translator";

describe("dom-translator bidirectional VI <-> EN", () => {
  it("translates Vietnamese to English and back cleanly", () => {
    expect(translateTextToEn("Quản lý nhãn dữ liệu")).toBe("Data Label Management");
    expect(translateTextToVi("Data Label Management")).toBe("Quản lý nhãn dữ liệu");
    expect(translateTextToEn("Hiển thị 0–0 trên 0")).toBe("Showing 0–0 of 0");
    expect(translateTextToVi("Showing 0–0 of 0")).toBe("Hiển thị 0–0 trên 0");
  });

  it("restores DOM nodes cleanly across VI -> EN -> VI -> EN without overwriting React t() nodes", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <span id="react-t">Trang chủ</span>
      <span id="dom-only">Quản lý nhãn dữ liệu</span>
      <input id="inp" placeholder="Tìm nhãn theo giá trị hoặc mô tả…" />
    `;

    // Initial VI -> EN: simulate React t() already updated #react-t to "Home"
    const reactNode = container.querySelector("#react-t")!;
    reactNode.textContent = "Home";
    applyDomLocale(container, "en");

    expect(reactNode.textContent).toBe("Home");
    expect(container.querySelector("#dom-only")!.textContent).toBe("Data Label Management");
    expect(container.querySelector("#inp")!.getAttribute("placeholder")).toBe(
      "Search labels by value or description...",
    );

    // Switch EN -> VI: React t() updates #react-t back to "Trang chủ"
    reactNode.textContent = "Trang chủ";
    applyDomLocale(container, "vi");

    expect(reactNode.textContent).toBe("Trang chủ");
    expect(container.querySelector("#dom-only")!.textContent).toBe("Quản lý nhãn dữ liệu");
    expect(container.querySelector("#inp")!.getAttribute("placeholder")).toBe(
      "Tìm nhãn theo giá trị hoặc mô tả…",
    );

    // Switch VI -> EN again
    reactNode.textContent = "Home";
    applyDomLocale(container, "en");
    expect(reactNode.textContent).toBe("Home");
    expect(container.querySelector("#dom-only")!.textContent).toBe("Data Label Management");
  });
});

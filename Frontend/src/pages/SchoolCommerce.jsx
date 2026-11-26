import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Pencil, Plus, ShoppingCart, Trash2 } from "lucide-react";
import FinanceOfficeShell, {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceTable,
  FinanceTabs,
  financeFieldClass,
} from "../components/FinanceOfficeShell";
import {
  asArray,
  financeHttp,
  financeResponseData,
  money,
} from "../lib/financeApi";
import { nextFinanceId, useFinanceCollection } from "../lib/financeStore";
import {
  STORE_CATEGORIES,
  STORE_SKUS_SEED,
} from "../lib/financeConstants";
import {
  classSection,
  sortByClassName,
  studentAdmission,
  studentName,
} from "../lib/financeHelpers";

const TABS = [
  { key: "inventory", label: "Store Inventory & Pricing (0)" },
  { key: "orders", label: "Student Order Billing & Fulfilment (0)" },
];

const emptyProduct = () => ({
  id: "",
  sku: "",
  name: "",
  category: "Uniforms",
  applicableClass: "All Classes",
  spec: "",
  price: 0,
  stock: 0,
  reorderLevel: 10,
});

const emptyOrder = () => ({
  studentId: "",
  productId: "",
  quantity: 1,
  paymentStatus: "Paid",
  orderStatus: "Delivered",
  notes: "",
});

function StatusPill({ children, tone = "slate" }) {
  const toneClass =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700"
        : tone === "rose"
          ? "bg-rose-50 text-rose-700"
          : "bg-slate-100 text-slate-600";
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${toneClass}`}>
      {children}
    </span>
  );
}

export default function SchoolCommerce() {
  const [tab, setTab] = useState(TABS[0].key);
  const [categoryFilter, setCategoryFilter] = useState("All Store Items");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productDraft, setProductDraft] = useState(emptyProduct());
  const [orderDraft, setOrderDraft] = useState(emptyOrder());
  const [modal, setModal] = useState({ type: "", row: null });

  // The reference store desk treats these four SKUs as the canonical catalogue.
  // Backend commerce records are intentionally not merged into this register.
  const [localSkus, setLocalSkus] = useFinanceCollection(
    "commerce-store-skus",
    STORE_SKUS_SEED,
  );
  const [localOrders, setLocalOrders] = useFinanceCollection(
    "commerce-counter-orders",
    [],
  );

  const loadStudents = useCallback(async () => {
    setLoading(true);
    const res = await financeHttp.get("/students").catch(() => null);
    if (res) setStudents(sortByClassName(asArray(financeResponseData(res, []))));
    setLoading(false);
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const productRows = useMemo(
    () => localSkus.map((sku) => ({ ...sku })),
    [localSkus],
  );

  const orderRows = useMemo(
    () => localOrders.map((order) => ({ ...order })),
    [localOrders],
  );

  const categoryCounts = useMemo(() => {
    const counts = {
      Uniforms: 0,
      Books: 0,
      Stationery: 0,
      Accessories: 0,
    };
    productRows.forEach((row) => {
      if (row.category in counts) counts[row.category] += 1;
    });
    return counts;
  }, [productRows]);

  const filteredProducts = useMemo(() => {
    if (categoryFilter === "All Store Items") return productRows;
    return productRows.filter((row) => row.category === categoryFilter);
  }, [productRows, categoryFilter]);

  const tabs = TABS.map((item) => ({
    ...item,
    label:
      item.key === "inventory"
        ? `Store Inventory & Pricing (${productRows.length})`
        : `Student Order Billing & Fulfilment (${orderRows.length})`,
  }));
  const activeTabLabel = tabs.find((item) => item.key === tab)?.label;

  const saveProduct = () => {
    if (!productDraft.name.trim()) {
      toast.warning("Item name is required.");
      return;
    }
    const record = {
      ...productDraft,
      id: productDraft.id || nextFinanceId("sku"),
      sku:
        productDraft.sku?.trim() ||
        `SKU-${String(localSkus.length + 1).padStart(3, "0")}`,
      name: productDraft.name.trim(),
      price: Number(productDraft.price || 0),
      stock: Number(productDraft.stock || 0),
      reorderLevel: Number(productDraft.reorderLevel || 0),
    };
    setLocalSkus((current) =>
      productDraft.id
        ? current.map((row) => (row.id === productDraft.id ? record : row))
        : [...current, record],
    );
    setProductDraft(emptyProduct());
    setModal({ type: "", row: null });
    toast.success("Store SKU saved.");
  };

  const saveOrder = () => {
    const student = students.find(
      (item) => String(item._id) === String(orderDraft.studentId),
    );
    const product = productRows.find(
      (item) => String(item.id) === String(orderDraft.productId),
    );
    if (!student || !product) {
      toast.warning("Select a student and a store item.");
      return;
    }
    const quantity = Math.max(1, Number(orderDraft.quantity || 1));
    const amount = Number(product.price || 0) * quantity;
    setLocalOrders((current) => [
      ...current,
      {
        id: nextFinanceId("order"),
        orderNo: `ORD-${String(current.length + 1).padStart(4, "0")}`,
        studentId: student._id,
        studentName: studentName(student),
        studentClass: classSection(student),
        itemsBilled: `${quantity}x ${product.name}`,
        amount,
        payment: orderDraft.paymentStatus,
        fulfilment: orderDraft.orderStatus,
        notes: orderDraft.notes,
      },
    ]);
    setOrderDraft(emptyOrder());
    setModal({ type: "", row: null });
    toast.success("Counter order created.");
  };

  const confirmDelete = () => {
    if (modal.type === "delete-product") {
      setLocalSkus((current) => current.filter((row) => row.id !== modal.row?.id));
      toast.success("Store SKU removed.");
    } else if (modal.type === "delete-order") {
      setLocalOrders((current) =>
        current.filter((row) => row.id !== modal.row?.id),
      );
      toast.success("Store order removed.");
    }
    setModal({ type: "", row: null });
  };

  const updateOrderStatus = (row, status) => {
    setLocalOrders((current) =>
      current.map((order) =>
        order.id === row.id ? { ...order, fulfilment: status } : order,
      ),
    );
    toast.success(`Order marked ${status}.`);
  };

  const categoryCards = [
    { label: "All Store Items", count: productRows.length },
    ...STORE_CATEGORIES.map((category) => ({
      label: `${category} Management`,
      category,
      count: categoryCounts[category] || 0,
    })),
  ];

  return (
    <FinanceOfficeShell
      active="school_commerce"
      title="School Commerce Suite"
      description="Uniform, books, stationery counter billing & stock reconciliation."
    >
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {categoryCards.map((card) => {
          const isActive = categoryFilter === (card.category || "All Store Items");
          return (
            <button
              key={card.label}
              type="button"
              onClick={() =>
                setCategoryFilter(card.category || "All Store Items")
              }
              className={`text-left bg-white border rounded-xl p-3.5 cursor-pointer transition ${
                isActive
                  ? "border-[#4834b8] ring-2 ring-[#4834b8]/10"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-700">
                {card.label}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                {card.count} SKUs in Stock
              </div>
            </button>
          );
        })}
      </div>

      <FinanceTabs
        tabs={tabs.map((item) => item.label)}
        active={activeTabLabel}
        onChange={(label) =>
          setTab(tabs.find((item) => item.label === label)?.key || "inventory")
        }
      />

      {tab === "inventory" && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex justify-end">
            <FinanceButton
              onClick={() => {
                setProductDraft(emptyProduct());
                setModal({ type: "product", row: null });
              }}
            >
              <Plus size={13} /> Add Store SKU
            </FinanceButton>
          </div>
          <FinanceTable
            headers={[
              "SKU",
              "Item Name",
              "Category",
              "Applicable Class & Spec",
              "Unit Price",
              "Stock in Hand",
              "Actions",
            ]}
          >
            {filteredProducts.length ? (
              filteredProducts.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-semibold">{row.sku || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-800">
                    {row.name}
                  </td>
                  <td className="px-3 py-2.5">{row.category}</td>
                  <td className="px-3 py-2.5">
                    {[row.applicableClass, row.spec].filter(Boolean).join(" · ")}
                  </td>
                  <td className="px-3 py-2.5">{money(row.price)}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill
                      tone={
                        Number(row.stock) <= Number(row.reorderLevel || 10)
                          ? "rose"
                          : "green"
                      }
                    >
                      {row.stock} Units
                    </StatusPill>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProductDraft({ ...row });
                          setModal({ type: "product", row });
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Edit SKU"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ type: "delete-product", row })}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete SKU"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                  No SKUs in this category.
                </td>
              </tr>
            )}
          </FinanceTable>
        </section>
      )}

      {tab === "orders" && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex justify-end">
            <FinanceButton
              onClick={() => {
                setOrderDraft(emptyOrder());
                setModal({ type: "order", row: null });
              }}
            >
              <ShoppingCart size={13} /> New Counter Order
            </FinanceButton>
          </div>
          <FinanceTable
            headers={[
              "Order No.",
              "Student & Class",
              "Items Billed",
              "Amount",
              "Payment",
              "Fulfilment",
              "Actions",
            ]}
          >
            {orderRows.length ? (
              orderRows.map((row) => {
                const student = students.find(
                  (item) => String(item._id) === String(row.studentId),
                );
                return (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold">{row.orderNo}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">
                        {studentName(student) || row.studentName || "Student"}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        #{studentAdmission(student)} ·{" "}
                        {classSection(student) || row.studentClass}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{row.itemsBilled}</td>
                    <td className="px-3 py-2.5 font-semibold">{money(row.amount)}</td>
                    <td className="px-3 py-2.5">
                      <StatusPill
                        tone={
                          String(row.payment).toLowerCase() === "paid"
                            ? "green"
                            : "amber"
                        }
                      >
                        {row.payment}
                      </StatusPill>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={row.fulfilment}
                        onChange={(event) =>
                          updateOrderStatus(row, event.target.value)
                        }
                        className={`${financeFieldClass} w-auto`}
                      >
                        {["Placed", "Packed", "Ready", "Delivered", "Cancelled"].map(
                          (status) => (
                            <option key={status}>{status}</option>
                          ),
                        )}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setModal({ type: "delete-order", row })}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete order"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                  No counter orders yet.
                </td>
              </tr>
            )}
          </FinanceTable>
        </section>
      )}

      <FinanceModal
        open={modal.type === "product"}
        title={modal.row ? "Edit Store SKU" : "Add Store SKU"}
        description="Create a new store sku record"
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton onClick={saveProduct}>
            {modal.row ? "Save Changes" : "Save Store SKU"}
          </FinanceButton>
        }
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <FinanceField label="Item Name" required>
            <input
              value={productDraft.name}
              onChange={(event) =>
                setProductDraft({ ...productDraft, name: event.target.value })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Category" required>
            <select
              value={productDraft.category}
              onChange={(event) =>
                setProductDraft({ ...productDraft, category: event.target.value })
              }
              className={financeFieldClass}
            >
              {STORE_CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label="SKU Code">
            <input
              value={productDraft.sku || ""}
              onChange={(event) =>
                setProductDraft({ ...productDraft, sku: event.target.value })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Applicable Class" required>
            <input
              value={productDraft.applicableClass}
              onChange={(event) =>
                setProductDraft({
                  ...productDraft,
                  applicableClass: event.target.value,
                })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Size / Edition">
            <input
              value={productDraft.spec}
              onChange={(event) =>
                setProductDraft({ ...productDraft, spec: event.target.value })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Unit Price (₹)" required>
            <input
              type="number"
              min="0"
              value={productDraft.price}
              onChange={(event) =>
                setProductDraft({
                  ...productDraft,
                  price: Number(event.target.value),
                })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Stock in Hand" required>
            <input
              type="number"
              min="0"
              value={productDraft.stock}
              onChange={(event) =>
                setProductDraft({
                  ...productDraft,
                  stock: Number(event.target.value),
                })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Reorder Alert Level">
            <input
              type="number"
              min="0"
              value={productDraft.reorderLevel}
              onChange={(event) =>
                setProductDraft({
                  ...productDraft,
                  reorderLevel: Number(event.target.value),
                })
              }
              className={financeFieldClass}
            />
          </FinanceField>
        </div>
      </FinanceModal>

      <FinanceModal
        open={modal.type === "order"}
        title="Add Store Order"
        description="Create a new store order record"
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton onClick={saveOrder}>Save Counter Order</FinanceButton>
        }
      >
        <FinanceField label="Select Student" required>
          <select
            value={orderDraft.studentId}
            onChange={(event) =>
              setOrderDraft({ ...orderDraft, studentId: event.target.value })
            }
            className={financeFieldClass}
          >
            <option value="">Select student</option>
            {students.map((student) => (
              <option key={student._id} value={student._id}>
                {studentName(student)} (Adm #{studentAdmission(student)} ·{" "}
                {classSection(student)})
              </option>
            ))}
          </select>
        </FinanceField>
        <FinanceField label="Store Item" required>
          <select
            value={orderDraft.productId}
            onChange={(event) =>
              setOrderDraft({ ...orderDraft, productId: event.target.value })
            }
            className={financeFieldClass}
          >
            <option value="">Select item</option>
            {productRows.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name} · {money(product.price)}
              </option>
            ))}
          </select>
        </FinanceField>
        <div className="grid sm:grid-cols-3 gap-3">
          <FinanceField label="Quantity">
            <input
              type="number"
              min="1"
              value={orderDraft.quantity}
              onChange={(event) =>
                setOrderDraft({
                  ...orderDraft,
                  quantity: Number(event.target.value),
                })
              }
              className={financeFieldClass}
            />
          </FinanceField>
          <FinanceField label="Payment">
            <select
              value={orderDraft.paymentStatus}
              onChange={(event) =>
                setOrderDraft({
                  ...orderDraft,
                  paymentStatus: event.target.value,
                })
              }
              className={financeFieldClass}
            >
              <option>Paid</option>
              <option>Pending</option>
            </select>
          </FinanceField>
          <FinanceField label="Fulfilment">
            <select
              value={orderDraft.orderStatus}
              onChange={(event) =>
                setOrderDraft({
                  ...orderDraft,
                  orderStatus: event.target.value,
                })
              }
              className={financeFieldClass}
            >
              <option>Delivered</option>
              <option>Packed</option>
              <option>Placed</option>
            </select>
          </FinanceField>
        </div>
        <FinanceField label="Counter Note">
          <textarea
            rows={2}
            value={orderDraft.notes}
            onChange={(event) =>
              setOrderDraft({ ...orderDraft, notes: event.target.value })
            }
            className={financeFieldClass}
          />
        </FinanceField>
      </FinanceModal>

      <FinanceModal
        open={["delete-product", "delete-order"].includes(modal.type)}
        title="Confirm Delete"
        description="This action cannot be undone."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton variant="danger" onClick={confirmDelete}>
            Yes, Delete
          </FinanceButton>
        }
      >
        <p className="text-xs text-slate-600">
          Remove{" "}
          <strong>
            {modal.type === "delete-product" ? "this store SKU" : "this store order"}
          </strong>
          ?
        </p>
      </FinanceModal>
    </FinanceOfficeShell>
  );
}

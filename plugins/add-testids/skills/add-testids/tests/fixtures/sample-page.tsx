export function CartPage() {
  return (
    <section>
      <input placeholder="Scan barcode" />
      <Button onClick={handleApplyDiscount}>Apply Discount</Button>
      <SelectTrigger>Choose store</SelectTrigger>
      {items.map((it) => (<li key={it.id}>{it.name}</li>))}
    </section>
  );
}

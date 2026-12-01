import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "./Products.css";
import { readCart, saveCart } from "./cartStorage.js";
import { apiUrl } from "./api.js";

function Products() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [minimumPrice, setMinimumPrice] = useState("");
  const [maximumPrice, setMaximumPrice] = useState("");
  const [stockOnly, setStockOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState("featured");
  const selectedCategory = searchParams.get("category") || "all";

  useEffect(() => {
    fetch(apiUrl("products"))
      .then((response) => {
        if (!response.ok) {
          throw new Error("Products load nahi hue");
        }
        return response.json();
      })
      .then((data) => {
        setProducts(Array.isArray(data) ? data : data.products || []);
      })
      .catch(() => {
        setError("Backend se products load nahi ho rahe.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const addToCart = (product) => {
    const cart = readCart();
    const existingProduct = cart.find((item) => item._id === product._id);

    if (existingProduct) {
      existingProduct.quantity += 1;
    } else {
      cart.push({ ...product, quantity: 1 });
    }

    saveCart(cart);
    alert(`${product.name} added to cart!`);
  };

  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))];
  const visibleProducts = products
    .filter((product) => {
      const query = search.trim().toLowerCase();
      const matchesSearch = !query ||
        product.name?.toLowerCase().includes(query) ||
        product.description?.toLowerCase().includes(query) ||
        product.category?.toLowerCase().includes(query);
      const matchesCategory = selectedCategory === "all" || product.category === selectedCategory;
      const matchesMinimum = minimumPrice === "" || Number(product.price) >= Number(minimumPrice);
      const matchesMaximum = maximumPrice === "" || Number(product.price) <= Number(maximumPrice);
      const matchesStock = !stockOnly || product.stock > 0;

      return matchesSearch && matchesCategory && matchesMinimum && matchesMaximum && matchesStock;
    })
    .sort((first, second) => {
      if (sortOrder === "price-low") return Number(first.price) - Number(second.price);
      if (sortOrder === "price-high") return Number(second.price) - Number(first.price);
      if (sortOrder === "name") return first.name.localeCompare(second.name);
      return 0;
    });

  const formatPrice = (price) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

  const handleCategoryChange = (event) => {
    const nextParams = new URLSearchParams(searchParams);
    if (event.target.value === "all") {
      nextParams.delete("category");
    } else {
      nextParams.set("category", event.target.value);
    }
    setSearchParams(nextParams);
  };

  const clearFilters = () => {
    setSearch("");
    setMinimumPrice("");
    setMaximumPrice("");
    setStockOnly(false);
    setSortOrder("featured");
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("category");
    setSearchParams(nextParams);
  };

  if (loading) {
    return <div className="products-state"><span className="products-loader" />Loading the MyShop collection...</div>;
  }

  if (error) {
    return <div className="products-state products-error"><h1>Collection unavailable</h1><p>{error} Backend check karo.</p></div>;
  }

  return (
    <div className="products-page">
      <section className="products-heading">
        <div>
          <span className="products-kicker">THE MYSHOP COLLECTION</span>
          <h1>Find your <em>favourite.</em></h1>
          <p>Everyday essentials and thoughtful upgrades, picked for you.</p>
        </div>
        <div className="products-heading-note"><span>01 / 04</span><strong>GOOD THINGS<br />LIVE HERE</strong></div>
      </section>

      <section className="products-toolbar" aria-label="Search and filter products">
        <label className="products-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="Search products, categories..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search products"
          />
        </label>

        <div className="products-filter-row">
          <label className="products-select-wrap">
            <span>Category</span>
            <select value={selectedCategory} onChange={handleCategoryChange}>
              <option value="all">All categories</option>
              {categories.map((category) => <option value={category} key={category}>{category}</option>)}
            </select>
          </label>

          <fieldset className="products-price-filter">
            <legend>Price range</legend>
            <label><span className="sr-only">Minimum price</span><span aria-hidden="true">₹</span><input type="number" min="0" placeholder="Min" value={minimumPrice} onChange={(event) => setMinimumPrice(event.target.value)} /></label>
            <span className="products-price-divider">—</span>
            <label><span className="sr-only">Maximum price</span><span aria-hidden="true">₹</span><input type="number" min="0" placeholder="Max" value={maximumPrice} onChange={(event) => setMaximumPrice(event.target.value)} /></label>
          </fieldset>

          <label className="products-stock-toggle">
            <input type="checkbox" checked={stockOnly} onChange={(event) => setStockOnly(event.target.checked)} />
            <span className="products-toggle-track" aria-hidden="true"><span /></span>
            <span>In stock</span>
          </label>

          <label className="products-select-wrap products-sort-wrap">
            <span>Sort by</span>
            <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
              <option value="featured">Featured</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
              <option value="name">Name: A to Z</option>
            </select>
          </label>
        </div>
      </section>

      <div className="products-results-bar">
        <p><strong>{visibleProducts.length}</strong> {visibleProducts.length === 1 ? "piece" : "pieces"} to discover</p>
        <span>THOUGHTFULLY PICKED BY MYSHOP</span>
      </div>

      {products.length === 0 ? (
        <div className="products-empty"><span>MS</span><h2>Our shelves are taking a breather.</h2><p>Check back soon for new arrivals.</p></div>
      ) : visibleProducts.length === 0 ? (
        <div className="products-empty"><span>⌕</span><h2>No matching finds just yet.</h2><p>Try changing your search or filters.</p><button type="button" onClick={clearFilters}>Clear all filters</button></div>
      ) : (
        <div className="products-grid">
          {visibleProducts.map((product, index) => (
            <article className="catalog-card" key={product._id}>
              <div className="catalog-card-image">
                <img
                  src={product.image || "https://placehold.co/500x500?text=MyShop"}
                  alt={product.name}
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.src = "https://placehold.co/500x500?text=MyShop";
                  }}
                />
                <span className={`catalog-stock-badge${product.stock > 0 ? " is-available" : " is-unavailable"}`}>
                  <span />{product.stock > 0 ? "In stock" : "Sold out"}
                </span>
                <span className="catalog-image-index">{String(index + 1).padStart(2, "0")}</span>
              </div>
              <div className="catalog-card-content">
                <span className="catalog-category">{product.category || "MYSHOP PICK"}</span>
                <h2>{product.name}</h2>
                <p className="catalog-description">{product.description || "A thoughtful pick for your everyday."}</p>
                <div className="catalog-card-bottom">
                  <div className="catalog-price-stock"><strong>{formatPrice(product.price)}</strong><span>{product.stock} available</span></div>
                  <button type="button" className="catalog-add-button" onClick={() => addToCart(product)} disabled={product.stock <= 0} aria-label={`${product.stock <= 0 ? "Out of stock" : "Add"} ${product.name} to cart`}>
                    <span>{product.stock <= 0 ? "Unavailable" : "Add to cart"}</span><b aria-hidden="true">{product.stock <= 0 ? "–" : "+"}</b>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default Products;

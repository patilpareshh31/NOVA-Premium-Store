
import {
  auth,
  db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  doc,
  setDoc,
  getDoc,
  collection,
  addDoc,
  getDocs
} from "./firebase.js";

// NOVA PREMIUM FASHION STORE

const products = [
  {
    id: 1,
    name: "Classic White Shirt",
    price: 1499,
    category: "men",
    image: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600",
    description: "A timeless white shirt with a clean and minimal design."
  },
  {
    id: 2,
    name: "Premium Black Jacket",
    price: 2499,
    category: "men",
    image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600",
    description: "A premium black jacket for a modern streetwear look."
  },
  {
    id: 3,
    name: "Minimal Beige Outfit",
    price: 1899,
    category: "women",
    image: "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=600",
    description: "A sophisticated beige outfit for everyday style."
  },
  {
    id: 4,
    name: "Urban Denim",
    price: 2199,
    category: "men",
    image: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=600",
    description: "Classic urban denim designed for everyday comfort."
  },
  {
    id: 5,
    name: "Casual Summer Look",
    price: 1699,
    category: "women",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=600",
    description: "A relaxed summer look with a fresh casual style."
  },
  {
    id: 6,
    name: "Modern Streetwear",
    price: 1999,
    category: "women",
    image: "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=600",
    description: "Modern streetwear for a bold and confident look."
  }
];

let cart = [];
let currentUser = null;
let currentProfile = null;
let orders = [];
let authLoadVersion = 0;
let isPlacingOrder = false;

// HELPERS

function getElement(id) {
  return document.getElementById(id);
}

function formatPrice(amount) {
  return Number(amount || 0).toLocaleString("en-IN");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function showMessage(message, isError = false) {
  const messageBox = getElement("auth-message");

  if (messageBox) {
    messageBox.textContent = message;
    messageBox.style.color = isError ? "#b33" : "#316b36";
  } else {
    alert(message);
  }
}

function getCartTotal() {
  return cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
}

function isValidPhone(phone) {
  return /^[0-9]{10}$/.test(String(phone || ""));
}

// ==================== CART PERSISTENCE ====================

function getCartStorageKey() {
  return currentUser?.uid
    ? `nova_cart_${currentUser.uid}`
    : "nova_cart_guest";
}

function saveCartToStorage() {
  try {
    const savedItems = cart.map(item => ({
      id: item.id,
      quantity: item.quantity
    }));

    localStorage.setItem(
      getCartStorageKey(),
      JSON.stringify(savedItems)
    );
  } catch (error) {
    console.error("Unable to save cart:", error);
  }
}

function loadCartFromStorage() {
  try {
    const savedCart = localStorage.getItem(getCartStorageKey());
    const parsedCart = savedCart ? JSON.parse(savedCart) : [];

    if (!Array.isArray(parsedCart)) {
      cart = [];
      return;
    }

    cart = parsedCart.map(savedItem => {
      const product = products.find(
        item => String(item.id) === String(savedItem.id)
      );

      const quantity = Number(savedItem.quantity);

      if (
        !product ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99
      ) {
        return null;
      }

      return {
        ...product,
        quantity
      };
    }).filter(Boolean);

  } catch (error) {
    console.error("Unable to load cart:", error);
    cart = [];
  }
}

// EMAIL VERIFICATION

function requiresEmailVerification(user) {
  if (!user) return false;

  return user.providerData.some(
    provider => provider.providerId === "password"
  );
}

function isEmailVerified(user) {
  if (!user) return false;

  return !requiresEmailVerification(user) || user.emailVerified;
}

function showVerificationSection(user) {
  getElement("signup-section").hidden = true;
  getElement("login-section").hidden = true;
  getElement("account-info").hidden = true;
  getElement("verification-section").hidden = false;
  getElement("google-login-btn").hidden = true;

  getElement("verification-email").textContent =
    user?.email || "";

  showMessage(
    "Please verify your email address before using checkout."
  );
}

async function handleResendVerification() {
  const user = auth.currentUser;

  if (!user) {
    showMessage("Please login again.", true);
    return;
  }

  if (!requiresEmailVerification(user)) {
    showMessage("This account does not require email verification.");
    return;
  }

  const button = getElement("resend-verification-btn");

  button.disabled = true;
  button.textContent = "SENDING...";

  try {
    await reload(user);

    if (auth.currentUser?.emailVerified) {
      currentUser = auth.currentUser;
      await loadUserProfile();
      showAccountDetails();
      showMessage("Your email is already verified.");
      return;
    }

    await sendEmailVerification(auth.currentUser);

    showMessage(
      "Verification email sent. Check your inbox and spam folder."
    );

  } catch (error) {
    console.error("Resend verification error:", error);

    if (error.code === "auth/too-many-requests") {
      showMessage(
        "Too many requests. Please wait before trying again.",
        true
      );
    } else {
      showMessage(
        "Could not send verification email. Please try again.",
        true
      );
    }
  } finally {
    button.disabled = false;
    button.textContent = "RESEND VERIFICATION EMAIL";
  }
}

async function handleCheckVerification() {
  const user = auth.currentUser;

  if (!user) {
    showMessage("Please login again.", true);
    return;
  }

  const button = getElement("check-verification-btn");

  button.disabled = true;
  button.textContent = "CHECKING...";

  try {
    await reload(user);
    currentUser = auth.currentUser;

    if (isEmailVerified(currentUser)) {
      await loadUserProfile();
      showAccountDetails();
      await loadOrders();

      showMessage(
        "Email verified successfully. Your account is ready."
      );
    } else {
      showMessage(
        "Email is not verified yet. Open the verification link in your inbox first.",
        true
      );
    }

  } catch (error) {
    console.error("Verification check error:", error);
    showMessage("Could not check verification. Please try again.", true);
  } finally {
    button.disabled = false;
    button.textContent = "I HAVE VERIFIED MY EMAIL";
  }
}

// DISPLAY PRODUCTS

function displayProducts() {
  const productList = getElement("product-list");
  const searchInput = getElement("search-input");
  const categoryFilter = getElement("category-filter");

  if (!productList) return;

  const searchText = searchInput
    ? searchInput.value.toLowerCase()
    : "";

  const selectedCategory = categoryFilter
    ? categoryFilter.value
    : "all";

  const filteredProducts = products.filter(product => {
    const matchesSearch =
      product.name.toLowerCase().includes(searchText) ||
      product.category.toLowerCase().includes(searchText);

    const matchesCategory =
      selectedCategory === "all" ||
      product.category === selectedCategory;

    return matchesSearch && matchesCategory;
  });

  if (filteredProducts.length === 0) {
    productList.innerHTML = "<p>No products found.</p>";
    return;
  }

  productList.innerHTML = filteredProducts.map(product => `
    <div class="product-card">
      <img src="${product.image}" alt="${escapeHTML(product.name)}">
      <div class="product-info">
        <h3>${escapeHTML(product.name)}</h3>
        <p>₹${formatPrice(product.price)}</p>
        <button class="product-action-btn"
          onclick="showProductDetails(${product.id})">
          VIEW DETAILS
        </button>
        <button class="product-action-btn"
          onclick="addToCart(${product.id})">
          ADD TO BAG
        </button>
      </div>
    </div>
  `).join("");
}

// PRODUCT DETAILS

function showProductDetails(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;

  getElement("detail-image").src = product.image;
  getElement("detail-name").textContent = product.name;
  getElement("detail-price").textContent =
    "₹" + formatPrice(product.price);
  getElement("detail-description").textContent =
    product.description;

  getElement("detail-add-btn").onclick = function () {
    addToCart(product.id);
    closeProductDetails();
  };

  getElement("product-modal").classList.add("active");
}

function closeProductDetails() {
  getElement("product-modal").classList.remove("active");
}

// CART

function addToCart(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;

  const existing = cart.find(item => item.id === id);

  if (existing) {
    if (existing.quantity >= 99) {
      alert("Maximum quantity reached.");
      return;
    }
    existing.quantity++;
  } else {
    cart.push({ ...product, quantity: 1 });
  }

  updateCart();
  alert("Product added to your bag!");
}

function updateCart() {
  saveCartToStorage();

  const count = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const countElement = getElement("cart-count");

  if (countElement) {
    countElement.textContent = count;
  }

  renderCart();
}

function renderCart() {
  const cartItems = getElement("cart-items");
  const cartTotal = getElement("cart-total");

  if (!cartItems || !cartTotal) return;

  if (cart.length === 0) {
    cartItems.innerHTML = "<p>Your bag is empty.</p>";
    cartTotal.textContent = "0";
    return;
  }

  cartItems.innerHTML = cart.map(item => `
    <div class="cart-item">
      <img src="${item.image}" alt="${escapeHTML(item.name)}">
      <div class="cart-item-info">
        <h3>${escapeHTML(item.name)}</h3>
        <p>₹${formatPrice(item.price)}</p>
        <div class="quantity-controls">
          <button onclick="changeQuantity(${item.id}, -1)">-</button>
          <span>${item.quantity}</span>
          <button onclick="changeQuantity(${item.id}, 1)">+</button>
        </div>
        <p>Subtotal: ₹${formatPrice(item.price * item.quantity)}</p>
      </div>
      <button class="remove-btn"
        onclick="removeItem(${item.id})">REMOVE</button>
    </div>
  `).join("");

  cartTotal.textContent = formatPrice(getCartTotal());
}

function changeQuantity(id, amount) {
  const item = cart.find(product => product.id === id);
  if (!item) return;

  item.quantity = Math.min(99, item.quantity + amount);

  if (item.quantity <= 0) {
    cart = cart.filter(product => product.id !== id);
  }

  updateCart();
}

function removeItem(id) {
  cart = cart.filter(item => item.id !== id);
  updateCart();
}

function clearCart() {
  cart = [];
  updateCart();
}

function showCart() {
  renderCart();
  getElement("cart-modal").classList.add("active");
}

function closeCart() {
  getElement("cart-modal").classList.remove("active");
}

// CHECKOUT

function checkout() {
  if (cart.length === 0) {
    alert("Your bag is empty!");
    return;
  }

  if (!currentUser) {
    alert("Please login before checkout.");
    closeCart();
    openAuth();
    showLogin();
    return;
  }

  if (!isEmailVerified(currentUser)) {
    alert("Please verify your email before checkout.");
    closeCart();
    openAuth();
    showVerificationSection(currentUser);
    return;
  }

  if (
    !currentProfile ||
    !currentProfile.fullName ||
    !currentProfile.phone ||
    !currentProfile.address
  ) {
    alert("Please complete your account profile before checkout.");
    closeCart();
    openAuth();
    showAccountDetails();
    return;
  }

  getElement("checkout-name").value =
    currentProfile.fullName || "";

  getElement("checkout-email").value =
    currentUser.email || "";

  getElement("checkout-phone").value =
    currentProfile.phone || "";

  getElement("checkout-address").value =
    currentProfile.address || "";

  getElement("checkout-total").textContent =
    formatPrice(getCartTotal());

  closeCart();
  getElement("checkout-modal").classList.add("active");
}

function closeCheckout() {
  getElement("checkout-modal").classList.remove("active");
}

// PLACE ORDER

async function placeOrder(event) {
  event.preventDefault();

  if (isPlacingOrder) return;

  if (!currentUser) {
    alert("Please login before placing an order.");
    closeCheckout();
    openAuth();
    showLogin();
    return;
  }

  const button = getElement("place-order-btn");

  isPlacingOrder = true;
  button.disabled = true;
  button.textContent = "VERIFYING ACCOUNT...";

  try {
    await reload(currentUser);
    currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("Your session has expired. Please login again.");
    }

    if (!isEmailVerified(currentUser)) {
      alert("Please verify your email before placing an order.");
      closeCheckout();
      openAuth();
      showVerificationSection(currentUser);
      return;
    }

    if (cart.length === 0) {
      alert("Your bag is empty.");
      return;
    }

    if (
      !currentProfile ||
      !currentProfile.fullName ||
      !currentProfile.phone ||
      !currentProfile.address
    ) {
      alert("Please complete your account profile before ordering.");
      closeCheckout();
      openAuth();
      showAccountDetails();
      return;
    }

    const name = getElement("checkout-name").value.trim();
    const phone = getElement("checkout-phone").value.trim();
    const address = getElement("checkout-address").value.trim();
    const email = currentUser.email;

    if (!name || !email || !phone || !address) {
      alert("Please complete all checkout fields.");
      return;
    }

    if (!isValidPhone(phone)) {
      alert("Enter a valid 10-digit mobile number.");
      return;
    }

    if (name.length > 100 || address.length > 500) {
      alert("Please check your name and address length.");
      return;
    }

    button.textContent = "PLACING ORDER...";

    const total = getCartTotal();

    const order = {
      customerName: name,
      email: email,
      phone: phone,
      address: address,
      items: cart.map(item => ({
        productId: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity
      })),
      total: total,
      status: "Order Placed",
      createdAt: new Date().toISOString()
    };

    await addDoc(
      collection(db, "users", currentUser.uid, "orders"),
      order
    );

    cart = [];
    updateCart();
    closeCheckout();
    getElement("checkout-form").reset();

    await loadOrders();

    alert("Your order has been placed successfully!");

  } catch (error) {
    console.error("Order error:", error);

    if (error.code === "permission-denied") {
      alert("Order permission denied. Check your account verification and Firebase rules.");
    } else {
      alert(error.message || "Order could not be saved. Please try again.");
    }

  } finally {
    isPlacingOrder = false;
    button.disabled = false;
    button.textContent = "PLACE ORDER";
  }
}

// LOAD ORDERS

async function loadOrders() {
  const orderList = getElement("order-list");

  if (!currentUser || !isEmailVerified(currentUser)) {
    orders = [];
    renderOrders();
    return;
  }

  try {
    const userId = currentUser.uid;

    const ordersRef = collection(
      db,
      "users",
      userId,
      "orders"
    );

    const snapshot = await getDocs(ordersRef);

    if (!currentUser || currentUser.uid !== userId) return;

    orders = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    orders.sort((a, b) =>
      String(b.createdAt || "").localeCompare(
        String(a.createdAt || "")
      )
    );

    renderOrders();

  } catch (error) {
    console.error("Order loading error:", error);

    if (orderList) {
      orderList.innerHTML =
        "<p class='empty-orders'>Could not load orders. Please try again.</p>";
    }
  }
}

function renderOrders() {
  const orderList = getElement("order-list");
  if (!orderList) return;

  if (!currentUser) {
    orderList.innerHTML =
      "<p class='empty-orders'>Please log in to view your orders.</p>";
    return;
  }

  if (!isEmailVerified(currentUser)) {
    orderList.innerHTML =
      "<p class='empty-orders'>Verify your email to access your orders.</p>";
    return;
  }

  if (orders.length === 0) {
    orderList.innerHTML =
      "<p class='empty-orders'>No orders yet.</p>";
    return;
  }

  orderList.innerHTML = orders.map(order => {
    const itemText = (order.items || []).map(item =>
      `${escapeHTML(item.name)} × ${Number(item.quantity || 0)}`
    ).join(", ");

    return `
      <div class="order-card">
        <h3>Order #${escapeHTML(order.id)}</h3>
        <p>Date: ${escapeHTML(order.createdAt || "")}</p>
        <p>Customer: ${escapeHTML(order.customerName || "")}</p>
        <p>Email: ${escapeHTML(order.email || "")}</p>
        <p>Items: ${itemText}</p>
        <p>Total: ₹${formatPrice(order.total)}</p>
        <span class="order-status">
          ${escapeHTML(order.status || "Order Placed")}
        </span>
      </div>
    `;
  }).join("");
}

// ACCOUNT MODAL

function openAuth() {
  getElement("auth-modal").classList.add("active");

  if (currentUser && !isEmailVerified(currentUser)) {
    showVerificationSection(currentUser);
  } else if (currentUser) {
    showAccountDetails();
  } else {
    showSignup();
  }
}

function closeAuth() {
  getElement("auth-modal").classList.remove("active");
}

function showSignup() {
  getElement("signup-section").hidden = false;
  getElement("login-section").hidden = true;
  getElement("verification-section").hidden = true;
  getElement("account-info").hidden = true;
  getElement("google-login-btn").hidden = false;
  showMessage("");
}

function showLogin() {
  getElement("signup-section").hidden = true;
  getElement("login-section").hidden = false;
  getElement("verification-section").hidden = true;
  getElement("account-info").hidden = true;
  getElement("google-login-btn").hidden = false;
  showMessage("");
}

// SAVE PROFILE

async function saveProfile(user, profile) {
  if (!user || !user.uid) {
    throw new Error("A valid signed-in account is required.");
  }

  const userRef = doc(db, "users", user.uid);

  await setDoc(userRef, {
    fullName: String(profile.fullName || "").trim(),
    email: user.email || "",
    phone: String(profile.phone || "").trim(),
    address: String(profile.address || "").trim(),
    updatedAt: new Date().toISOString()
  }, { merge: true });

  const snapshot = await getDoc(userRef);

  currentProfile = snapshot.exists()
    ? snapshot.data()
    : null;
}

async function loadUserProfile() {
  if (!currentUser) {
    currentProfile = null;
    return;
  }

  const userId = currentUser.uid;
  const userRef = doc(db, "users", userId);
  const snapshot = await getDoc(userRef);

  if (!currentUser || currentUser.uid !== userId) return;

  if (snapshot.exists()) {
    currentProfile = snapshot.data();
  } else {
    await saveProfile(currentUser, {
      fullName: currentUser.displayName || "",
      phone: "",
      address: ""
    });
  }
}

// SIGNUP

async function handleSignup(event) {
  event.preventDefault();

  const fullName = getElement("signup-name").value.trim();
  const email = getElement("signup-email").value.trim();
  const phone = getElement("signup-phone").value.trim();
  const address = getElement("signup-address").value.trim();
  const password = getElement("signup-password").value;

  if (!fullName || !email || !phone || !address || !password) {
    showMessage("Please complete all fields.", true);
    return;
  }

  if (!isValidPhone(phone)) {
    showMessage("Enter a valid 10-digit mobile number.", true);
    return;
  }

  if (password.length < 6) {
    showMessage("Password must be at least 6 characters.", true);
    return;
  }

  const button = event.submitter;

  if (button) {
    button.disabled = true;
    button.textContent = "CREATING ACCOUNT...";
  }

  try {
    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    currentUser = result.user;

    await saveProfile(result.user, {
      fullName,
      phone,
      address
    });

    showVerificationSection(result.user);

    try {
      await sendEmailVerification(result.user);

      showMessage(
        "Account created. Verification email sent. Check your inbox and spam folder."
      );
    } catch (emailError) {
      console.error("Verification email error:", emailError);

      showMessage(
        "Account created, but verification email could not be sent. Use RESEND VERIFICATION EMAIL.",
        true
      );
    }

  } catch (error) {
    console.error("Signup error:", error);

    if (error.code === "auth/email-already-in-use") {
      showMessage(
        "This email already has an account. Please login instead.",
        true
      );
    } else {
      showMessage(error.message, true);
    }

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "CREATE ACCOUNT";
    }
  }
}

// LOGIN

async function handleLogin(event) {
  event.preventDefault();

  const email = getElement("login-email").value.trim();
  const password = getElement("login-password").value;
  const button = event.submitter;

  if (!email || !password) {
    showMessage("Enter your email and password.", true);
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = "LOGGING IN...";
  }

  try {
    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    currentUser = result.user;

    await reload(currentUser);
    currentUser = auth.currentUser;

    if (!isEmailVerified(currentUser)) {
      showVerificationSection(currentUser);

      showMessage(
        "Your email is not verified. Verify it before continuing.",
        true
      );
      return;
    }

    await loadUserProfile();
    await loadOrders();

    closeAuth();
    showMessage("Login successful.");

  } catch (error) {
    console.error("Login error:", error);
    showMessage(error.message, true);

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "LOGIN";
    }
  }
}

// FORGOT PASSWORD

async function handleForgotPassword() {
  const email = getElement("login-email").value.trim();
  const button = getElement("forgot-password-btn");

  if (!email) {
    showMessage(
      "Please enter your registered email address first.",
      true
    );
    getElement("login-email").focus();
    return;
  }

  button.disabled = true;
  button.textContent = "SENDING RESET LINK...";

  try {
    await sendPasswordResetEmail(auth, email);

    showMessage(
      "Password reset email sent. Check your inbox and spam folder."
    );

  } catch (error) {
    console.error("Password reset error:", error);

    if (
      error.code === "auth/user-not-found" ||
      error.code === "auth/invalid-email"
    ) {
      showMessage(
        "Please check your email address and try again.",
        true
      );
    } else if (error.code === "auth/too-many-requests") {
      showMessage(
        "Too many attempts. Please try again later.",
        true
      );
    } else {
      showMessage(
        "Could not send reset email. Please try again.",
        true
      );
    }

  } finally {
    button.disabled = false;
    button.textContent = "Forgot Password?";
  }
}

// GOOGLE LOGIN

async function handleGoogleLogin() {
  const button = getElement("google-login-btn");

  button.disabled = true;
  button.textContent = "CONNECTING...";

  try {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);

    currentUser = result.user;

    await loadUserProfile();

    showAccountDetails();

    if (!currentProfile?.phone || !currentProfile?.address) {
      showMessage(
        "Please add your mobile number and delivery address, then save your profile."
      );
    } else {
      showMessage("Google login successful.");
    }

    await loadOrders();

  } catch (error) {
    console.error("Google login error:", error);
    showMessage(error.message, true);

  } finally {
    button.disabled = false;
    button.textContent = "CONTINUE WITH GOOGLE";
  }
}

// SHOW ACCOUNT DETAILS

function showAccountDetails() {
  getElement("signup-section").hidden = true;
  getElement("login-section").hidden = true;
  getElement("verification-section").hidden = true;
  getElement("google-login-btn").hidden = true;
  getElement("account-info").hidden = false;

  getElement("profile-name").value =
    currentProfile?.fullName || currentUser?.displayName || "";

  getElement("profile-email").value =
    currentUser?.email || "";

  getElement("profile-phone").value =
    currentProfile?.phone || "";

  getElement("profile-address").value =
    currentProfile?.address || "";
}

// UPDATE PROFILE

async function handleProfileUpdate(event) {
  event.preventDefault();

  if (!currentUser) {
    showMessage("Please login first.", true);
    return;
  }

  const fullName = getElement("profile-name").value.trim();
  const phone = getElement("profile-phone").value.trim();
  const address = getElement("profile-address").value.trim();
  const button = event.submitter;

  if (!fullName || !phone || !address) {
    showMessage("Please complete all profile fields.", true);
    return;
  }

  if (!isValidPhone(phone)) {
    showMessage("Enter a valid 10-digit mobile number.", true);
    return;
  }

  if (fullName.length > 100 || address.length > 500) {
    showMessage("Please check your name and address length.", true);
    return;
  }

  if (button) {
    button.disabled = true;
  }

  try {
    await saveProfile(currentUser, {
      fullName,
      phone,
      address
    });

    showMessage("Profile updated successfully.");

  } catch (error) {
    console.error("Profile update error:", error);
    showMessage(error.message, true);

  } finally {
    if (button) {
      button.disabled = false;
    }
  }
}

// LOGOUT

async function handleLogout() {
  try {
    await signOut(auth);

    currentUser = null;
    currentProfile = null;
    orders = [];

    closeAuth();
    renderOrders();

    alert("You have been logged out.");

  } catch (error) {
    console.error("Logout error:", error);
    showMessage(error.message, true);
  }
}

// FIREBASE AUTH STATE

onAuthStateChanged(auth, async user => {
  const loadVersion = ++authLoadVersion;

  currentUser = user;

  // Load the correct user-specific or guest cart.
  loadCartFromStorage();
  updateCart();

  const accountButton = getElement("account-button");

  if (!user) {
    currentProfile = null;
    orders = [];

    if (accountButton) {
      accountButton.textContent = "ACCOUNT";
    }

    renderOrders();
    return;
  }

  if (accountButton) {
    accountButton.textContent = "MY ACCOUNT";
  }

  try {
    await loadUserProfile();

    if (loadVersion !== authLoadVersion) return;

    if (getElement("auth-modal").classList.contains("active")) {
      if (!isEmailVerified(currentUser)) {
        showVerificationSection(currentUser);
      } else {
        showAccountDetails();
      }
    }

    if (isEmailVerified(currentUser)) {
      await loadOrders();
    } else {
      orders = [];
      renderOrders();
    }

  } catch (error) {
    console.error("Account loading error:", error);
  }
});

// CONNECT FORMS AND BUTTONS

getElement("signup-form").addEventListener(
  "submit",
  handleSignup
);

getElement("login-form").addEventListener(
  "submit",
  handleLogin
);

getElement("forgot-password-btn").addEventListener(
  "click",
  handleForgotPassword
);

getElement("profile-form").addEventListener(
  "submit",
  handleProfileUpdate
);

getElement("checkout-form").addEventListener(
  "submit",
  placeOrder
);

getElement("google-login-btn").addEventListener(
  "click",
  handleGoogleLogin
);

getElement("logout-btn").addEventListener(
  "click",
  handleLogout
);

getElement("resend-verification-btn").addEventListener(
  "click",
  handleResendVerification
);

getElement("check-verification-btn").addEventListener(
  "click",
  handleCheckVerification
);

getElement("verification-logout-btn").addEventListener(
  "click",
  handleLogout
);

getElement("search-input").addEventListener(
  "input",
  displayProducts
);

getElement("category-filter").addEventListener(
  "change",
  displayProducts
);

// INITIAL PAGE LOAD

displayProducts();
updateCart();
renderOrders();

// MAKE HTML BUTTON FUNCTIONS AVAILABLE

Object.assign(window, {
  showProductDetails,
  closeProductDetails,
  addToCart,
  changeQuantity,
  removeItem,
  clearCart,
  showCart,
  closeCart,
  checkout,
  closeCheckout,
  closeAuth,
  openAuth,
  showSignup,
  showLogin
});

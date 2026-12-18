import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ShieldCheck, Truck, CheckCircle2, ArrowLeft } from "lucide-react";

import { useAppDispatch, useAppSelector } from "../App/hooks";
import { fetchSingleProduct } from "../features/productFeature/productSlice";

import { priceFormat } from "../utils/constants";

import SuggestedProducts from "../features/productFeature/product/SuggestedProducts";
import { AddToCart } from "../features/cartFeature/cart";

import { Loading } from "../components/global_components";
import ImageWithSkeleton from "../components/global_components/ImageWithSkeleton";
import { SeoHead, SITE_ORIGIN } from "../seo/SeoHead";

const SingleProductPage = () => {
  const { id } = useParams();

  const dispatch = useAppDispatch();

  const [selectedImage, setSelectedImage] = useState(0);

  const { single_product, single_product_loading, single_product_error } = useAppSelector(
    (state) => state.product,
  );

  useEffect(() => {
    if (id) {
      dispatch(fetchSingleProduct(id));
    }
  }, [dispatch, id]);

  useEffect(() => {
    setSelectedImage(0);
  }, [single_product]);

  const matchesProductRoute =
    typeof id === "string" &&
    typeof single_product._id === "string" &&
    single_product._id.toLowerCase() === id.toLowerCase() &&
    Boolean(single_product.productName);
  const canonicalPath = `/shop/${id || ""}`;
  const productNotFound =
    single_product_error === "Product not found." ||
    single_product_error === "Invalid product ID." ||
    (matchesProductRoute && single_product.active === false);
  const productImages = Array.isArray(single_product.images)
    ? single_product.images.filter((image) => image.startsWith("https://"))
    : [];
  const productSchema = matchesProductRoute
    ? {
        "@type": "Product",
        "@id": `${SITE_ORIGIN}${canonicalPath}#product`,
        name: single_product.productName,
        description: single_product.description,
        ...(productImages.length ? { image: productImages } : {}),
        category: single_product.category,
        brand: { "@id": `${SITE_ORIGIN}/#organization` },
        offers: {
          "@type": "Offer",
          url: `${SITE_ORIGIN}${canonicalPath}`,
          price: Number(single_product.price).toFixed(2),
          priceCurrency: "USD",
          availability: `https://schema.org/${
            single_product.totalQuantity > 0 ? "InStock" : "OutOfStock"
          }`,
        },
      }
    : undefined;

  if (single_product_loading || (!matchesProductRoute && !single_product_error)) {
    return (
      <>
        <SeoHead
          title="Product | Ajangbile Heritage"
          description="View a product from Ajangbile Heritage."
          canonicalPath={canonicalPath}
          pageType="WebPage"
        />
        <Loading />
      </>
    );
  }

  if (single_product_error || productNotFound) {
    const temporarilyUnavailable = !productNotFound;

    return (
      <>
        <SeoHead
          title={
            temporarilyUnavailable
              ? "Product | Ajangbile Heritage"
              : "Product Not Found | Ajangbile Heritage"
          }
          description={
            temporarilyUnavailable
              ? "View a product from Ajangbile Heritage."
              : "This product could not be found."
          }
          canonicalPath={canonicalPath}
          robots={productNotFound ? "noindex, follow" : "index, follow"}
          pageType="WebPage"
        />
        <div className="max-w-4xl mx-auto px-6 py-24 text-center">
          <h1 className="text-3xl font-bold text-purple-950 mb-4">
            {temporarilyUnavailable
              ? "Product temporarily unavailable"
              : "Product not found"}
          </h1>
          <p className="text-gray-600 mb-8">
            {temporarilyUnavailable
              ? "Please try again in a moment."
              : "This product may have been removed or is no longer available."}
          </p>
          {temporarilyUnavailable && (
            <button
              type="button"
              onClick={() => id && dispatch(fetchSingleProduct(id))}
              className="text-purple-800 font-semibold hover:underline"
            >
              Try again
            </button>
          )}
          <div className="mt-8">
            <Link to="/shop" className="text-purple-800 font-semibold hover:underline">
              Back to shop
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <SeoHead
        title={
          matchesProductRoute
            ? `${single_product.productName} | Ajangbile Heritage`
            : "Product Not Found | Ajangbile Heritage"
        }
        description={
          matchesProductRoute
            ? single_product.description
            : "This product could not be found."
        }
        canonicalPath={canonicalPath}
        robots={matchesProductRoute ? "index, follow" : "noindex, follow"}
        pageType="WebPage"
        openGraphType="website"
        image={productImages[0]}
        imageAlt={single_product.productName || "Ajangbile Heritage product"}
        breadcrumbs={
          matchesProductRoute
            ? [
                { name: "Home", path: "/" },
                { name: "Shop", path: "/shop" },
                { name: single_product.productName, path: canonicalPath },
              ]
            : undefined
        }
        jsonLd={productSchema ? [productSchema] : undefined}
      />
      <div className="bg-gray-50">
      {/* HERO */}

      <section className="bg-gradient-to-r from-purple-950 via-purple-900 to-purple-800 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 text-yellow-300 hover:text-white transition mb-10"
          >
            <ArrowLeft size={18} />
            Back to Shop
          </Link>

          <p className="uppercase tracking-[6px] text-yellow-400 font-semibold">
            Ajangbile Heritage
          </p>

          <h1 className="text-4xl md:text-6xl font-black text-white mt-5">
            {single_product.productName}
          </h1>
        </div>
      </section>

      {/* PRODUCT */}

      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="grid lg:grid-cols-2 gap-16 items-start">
          {/* LEFT */}

          <div>
            <div className="bg-white rounded-3xl shadow-xl p-8">
              <ImageWithSkeleton
                src={
                  single_product.images?.[selectedImage] ??
                  single_product.images?.[0]
                }
                alt={single_product.productName}
                customStyle="w-full h-[550px] object-contain"
              />
            </div>

            {single_product.images?.length > 1 && (
              <div className="grid grid-cols-4 gap-4 mt-6">
                {single_product.images.map((image, index) => (
                  <button
                    key={index}
                    onClick={() => setSelectedImage(index)}
                    className={`rounded-2xl overflow-hidden border-2 transition ${
                      selectedImage === index
                        ? "border-yellow-500"
                        : "border-gray-200"
                    }`}
                  >
                    <ImageWithSkeleton
                      src={image}
                      alt={single_product.productName}
                      customStyle="w-full h-24 object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT */}

          <div>
            <div className="flex flex-wrap gap-3">
              <span className="bg-purple-100 text-purple-900 px-4 py-2 rounded-full font-semibold capitalize">
                {single_product.category}
              </span>

              <span className="bg-green-100 text-green-700 px-4 py-2 rounded-full font-semibold">
                In Stock
              </span>
            </div>

            <h2 className="text-5xl font-black text-purple-950 mt-8">
              {single_product.productName}
            </h2>

            <div className="text-4xl font-black text-yellow-600 mt-6">
              {priceFormat(single_product.price)}
            </div>

            <p className="text-gray-600 leading-8 text-lg mt-8">
              {single_product.description}
            </p>

            <div className="grid gap-5 mt-10">
              <div className="flex items-center gap-4 bg-white rounded-2xl p-5 shadow">
                <ShieldCheck className="text-green-600" size={28} />

                <div>
                  <h3 className="font-bold text-purple-950">Secure Payment</h3>

                  <p className="text-gray-500 text-sm">
                    Protected checkout with encrypted payment.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 bg-white rounded-2xl p-5 shadow">
                <Truck className="text-purple-900" size={28} />

                <div>
                  <h3 className="font-bold text-purple-950">
                    Nationwide Delivery
                  </h3>

                  <p className="text-gray-500 text-sm">
                    Delivery available across Nigeria.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 bg-white rounded-2xl p-5 shadow">
                <CheckCircle2 className="text-yellow-500" size={28} />

                <div>
                  <h3 className="font-bold text-purple-950">
                    Authentic Product
                  </h3>

                  <p className="text-gray-500 text-sm">
                    Carefully selected traditional spiritual products.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-12">
              <AddToCart product={single_product} />
            </div>
          </div>
        </div>
      </section>

      {/* DESCRIPTION */}

      <section className="max-w-7xl mx-auto px-6 pb-20">
        <div className="bg-white rounded-3xl shadow-lg p-10">
          <h2 className="text-3xl font-black text-purple-950 mb-8">
            Product Description
          </h2>

          <div className="text-gray-700 leading-9 text-lg whitespace-pre-line">
            {single_product.description}
          </div>
        </div>
      </section>

      <SuggestedProducts />
      </div>
    </>
  );
};

export default SingleProductPage;

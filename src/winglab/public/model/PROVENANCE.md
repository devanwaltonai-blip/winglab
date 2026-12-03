# Local vision backbone

MobileNet V2, alpha 0.50, 224 × 224, without classification head.
Downloaded from Google’s Teachable Machine model storage, using the model URL
published in Google Creative Lab’s `teachablemachine-community` image library:

https://storage.googleapis.com/teachable-machine-models/mobilenet_v2_weights_tf_dim_ordering_tf_kernels_0.50_224_no_top/model.json

https://github.com/googlecreativelab/teachablemachine-community/blob/master/libraries/image/src/custom-mobilenet.ts

The model topology and binary weights are unchanged. Winglab averages the spatial
output into feature vectors and trains its own small classifier on top of them,
in the browser, from the samples a student records.
